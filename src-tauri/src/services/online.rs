//! The only code that talks to the internet. Weather and lyrics are off until
//! the user turns them on; the update check can be turned off. Nothing is sent
//! beyond what each request needs.
use crate::{configuration::Weather as WeatherCfg, error::{Error, Result}};
use serde::Serialize;
use serde_json::Value;
use std::{collections::BTreeMap, time::Duration};
use ts_rs::TS;

#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct WeatherDay { pub date: String, pub min: f64, pub max: f64, pub sky: String }
#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct WeatherNow {
    pub place: String, pub temp: f64, pub feels: f64, pub humidity: f64, pub wind: f64, /** clear | partly | cloudy | fog | rain | snow | storm */ pub sky: String,
    pub day: bool, pub days: Vec<WeatherDay>, pub units: String, pub source: String, #[ts(type = "number")] pub at: i64,
}
#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct Place { pub name: String, pub region: String, pub lat: f64, pub lon: f64 }
#[derive(Clone, Debug, Serialize, TS)] #[ts(export)]
pub struct LyricLine { /** null when the lyrics are not timed */ #[ts(type = "number | null")] pub ms: Option<i64>, pub text: String }

fn agent(seconds: u64) -> ureq::Agent {
    ureq::Agent::config_builder().https_only(true)
        .timeout_global(Some(Duration::from_secs(seconds)))
        .tls_config(ureq::tls::TlsConfig::builder().provider(ureq::tls::TlsProvider::NativeTls).build())
        .user_agent(concat!("Tessera/", env!("CARGO_PKG_VERSION"))).build().into()
}

/// (size, reader). The size is 0 when the server does not say.
pub(crate) fn download(url: &str) -> Result<(u64, impl std::io::Read)> {
    let r = agent(600).get(url).call().map_err(|_| Error::msg("The update could not be downloaded. Check your connection."))?;
    let body = r.into_body();
    Ok((body.content_length().unwrap_or(0), body.into_reader()))
}

pub(crate) fn get(url: &str, query: &[(&str, String)]) -> Result<Value> {
    let mut r = agent(12).get(url);
    for (k, v) in query { r = r.query(*k, v); }
    match r.call() {
        Ok(mut r) => r.body_mut().with_config().limit(2_000_000).read_json().map_err(|_| Error::msg("The service sent an unreadable answer")),
        Err(ureq::Error::StatusCode(401 | 403)) => Err(Error::msg("The service rejected the API key")),
        Err(ureq::Error::StatusCode(404)) => Err(Error::msg("Nothing found")),
        Err(ureq::Error::StatusCode(c)) => Err(Error::msg(format!("The service returned an error ({c})"))),
        Err(_) => Err(Error::msg("Could not reach the service. Check your connection.")),
    }
}
fn f(v: &Value) -> Result<f64> { v.as_f64().ok_or_else(|| Error::msg("The service sent incomplete data")) }

pub fn places(q: &str) -> Result<Vec<Place>> {
    let v = get("https://geocoding-api.open-meteo.com/v1/search", &[("name", q.into()), ("count", "6".into())])?;
    Ok(v["results"].as_array().into_iter().flatten().filter_map(|r| Some(Place {
        name: r["name"].as_str()?.into(),
        region: [r["admin1"].as_str(), r["country"].as_str()].into_iter().flatten().collect::<Vec<_>>().join(", "),
        lat: r["latitude"].as_f64()?, lon: r["longitude"].as_f64()?,
    })).collect())
}

fn wmo(c: u64) -> &'static str {
    match c { 0 => "clear", 1 | 2 => "partly", 3 => "cloudy", 45 | 48 => "fog", 51..=67 | 80..=82 => "rain", 71..=77 | 85 | 86 => "snow", 95..=99 => "storm", _ => "cloudy" }
}
fn owm(c: u64) -> &'static str {
    match c { 200..=299 => "storm", 300..=599 => "rain", 600..=699 => "snow", 700..=799 => "fog", 800 => "clear", 801 | 802 => "partly", _ => "cloudy" }
}

pub fn weather(c: &WeatherCfg, key: Option<String>) -> Result<WeatherNow> {
    if c.place.is_empty() { return Err(Error::msg("Choose a place in Settings, Widgets and weather")); }
    let at = chrono::Utc::now().timestamp_millis();
    let (lat, lon) = (c.lat.to_string(), c.lon.to_string());
    if c.provider == "openweathermap" {
        let key = key.ok_or_else(|| Error::msg("Add your OpenWeatherMap API key in Settings, Widgets and weather"))?;
        let q = [("lat", lat), ("lon", lon), ("units", c.units.clone()), ("appid", key)];
        let n = get("https://api.openweathermap.org/data/2.5/weather", &q)?;
        let fc = get("https://api.openweathermap.org/data/2.5/forecast", &q)?;
        let mut days: BTreeMap<String, WeatherDay> = BTreeMap::new();
        for e in fc["list"].as_array().into_iter().flatten() {
            let (Some(d), Some(lo), Some(hi)) = (e["dt_txt"].as_str().and_then(|s| s.get(..10)), e["main"]["temp_min"].as_f64(), e["main"]["temp_max"].as_f64()) else { continue };
            let sky = owm(e["weather"][0]["id"].as_u64().unwrap_or(0));
            let x = days.entry(d.into()).or_insert(WeatherDay { date: d.into(), min: lo, max: hi, sky: sky.into() });
            x.min = x.min.min(lo); x.max = x.max.max(hi);
            if e["dt_txt"].as_str().is_some_and(|s| s.contains("12:00")) { x.sky = sky.into(); }
        }
        // OpenWeatherMap reports m/s in metric; the UI shows km/h.
        let wind = f(&n["wind"]["speed"])? * if c.units == "metric" { 3.6 } else { 1.0 };
        return Ok(WeatherNow {
            place: c.place.clone(), temp: f(&n["main"]["temp"])?, feels: f(&n["main"]["feels_like"])?, humidity: f(&n["main"]["humidity"])?, wind,
            sky: owm(n["weather"][0]["id"].as_u64().unwrap_or(0)).into(), day: n["weather"][0]["icon"].as_str().is_none_or(|i| i.ends_with('d')),
            days: days.into_values().take(5).collect(), units: c.units.clone(), source: "OpenWeatherMap".into(), at,
        });
    }
    let imp = c.units == "imperial";
    let v = get("https://api.open-meteo.com/v1/forecast", &[
        ("latitude", lat), ("longitude", lon), ("timezone", "auto".into()), ("forecast_days", "5".into()),
        ("current", "temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code,is_day".into()),
        ("daily", "temperature_2m_min,temperature_2m_max,weather_code".into()),
        ("temperature_unit", if imp { "fahrenheit" } else { "celsius" }.into()), ("wind_speed_unit", if imp { "mph" } else { "kmh" }.into()),
    ])?;
    let (n, d) = (&v["current"], &v["daily"]);
    let days = d["time"].as_array().into_iter().flatten().enumerate().filter_map(|(i, t)| Some(WeatherDay {
        date: t.as_str()?.into(), min: d["temperature_2m_min"][i].as_f64()?, max: d["temperature_2m_max"][i].as_f64()?, sky: wmo(d["weather_code"][i].as_u64()?).into(),
    })).collect();
    Ok(WeatherNow {
        place: c.place.clone(), temp: f(&n["temperature_2m"])?, feels: f(&n["apparent_temperature"])?, humidity: f(&n["relative_humidity_2m"])?, wind: f(&n["wind_speed_10m"])?,
        sky: wmo(n["weather_code"].as_u64().unwrap_or(3)).into(), day: n["is_day"].as_u64() != Some(0), days, units: c.units.clone(), source: "Open-Meteo".into(), at,
    })
}

pub fn lyrics(title: &str, artist: &str, album: &str, seconds: i64) -> Result<Vec<LyricLine>> {
    let v = get("https://lrclib.net/api/get", &[("track_name", title.into()), ("artist_name", artist.into()), ("album_name", album.into()), ("duration", seconds.to_string())])?;
    if let Some(s) = v["syncedLyrics"].as_str().filter(|s| !s.is_empty()) { return Ok(parse_lrc(s)); }
    Ok(v["plainLyrics"].as_str().unwrap_or("").lines().map(|l| LyricLine { ms: None, text: l.into() }).collect())
}

pub fn parse_lrc(s: &str) -> Vec<LyricLine> {
    let mut out: Vec<LyricLine> = s.lines().filter_map(|l| {
        let (t, text) = l.strip_prefix('[')?.split_once(']')?;
        let (m, sec) = t.split_once(':')?;
        Some(LyricLine { ms: Some(((m.parse::<f64>().ok()? * 60.0 + sec.parse::<f64>().ok()?) * 1000.0).round() as i64), text: text.trim().into() })
    }).collect();
    out.sort_by_key(|l| l.ms);
    out
}

#[cfg(test)]
mod tests {
    #[test]
    fn lrc() {
        let l = super::parse_lrc("[ar:Someone]\n[00:12.50] one\n[01:02.00]two\njunk");
        assert_eq!(l.iter().map(|l| (l.ms.unwrap(), l.text.as_str())).collect::<Vec<_>>(), [(12500, "one"), (62000, "two")]);
    }
}
