//! System media sessions: works with any player that shows up in the Windows
//! volume flyout. Event-driven; the thread sleeps until something changes.
use crate::{error::{Error, Result}, platform::{MediaAction, MediaInfo}};
use base64::{engine::general_purpose::STANDARD, Engine};
use std::{sync::mpsc::{channel, Sender}, time::Duration};
use windows::{Foundation::TypedEventHandler, Media::Control::{
    GlobalSystemMediaTransportControlsSession as Session, GlobalSystemMediaTransportControlsSessionManager as Manager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
}, Storage::Streams::DataReader};

const EPOCH_DIFF_MS: i64 = 11_644_473_600_000;

struct Watch { s: Session, props: i64, play: i64, time: i64 }
impl Watch {
    fn new(s: Session, tx: &Sender<()>) -> Result<Self> {
        let (a, b, c) = (tx.clone(), tx.clone(), tx.clone());
        Ok(Self {
            props: s.MediaPropertiesChanged(&TypedEventHandler::new(move |_, _| { let _ = a.send(()); Ok(()) }))?,
            play: s.PlaybackInfoChanged(&TypedEventHandler::new(move |_, _| { let _ = b.send(()); Ok(()) }))?,
            time: s.TimelinePropertiesChanged(&TypedEventHandler::new(move |_, _| { let _ = c.send(()); Ok(()) }))?,
            s,
        })
    }
}
impl Drop for Watch {
    fn drop(&mut self) {
        let _ = self.s.RemoveMediaPropertiesChanged(self.props);
        let _ = self.s.RemovePlaybackInfoChanged(self.play);
        let _ = self.s.RemoveTimelinePropertiesChanged(self.time);
    }
}

pub fn run(cb: impl Fn(MediaInfo) + Send + 'static) -> Result<()> {
    let m = Manager::RequestAsync()?.join()?;
    let (tx, rx) = channel();
    let (t1, t2) = (tx.clone(), tx.clone());
    m.CurrentSessionChanged(&TypedEventHandler::new(move |_, _| { let _ = t1.send(()); Ok(()) }))?;
    m.SessionsChanged(&TypedEventHandler::new(move |_, _| { let _ = t2.send(()); Ok(()) }))?;
    let _ = tx.send(());
    let mut watch: Option<Watch> = None;
    let mut art: (String, Option<String>) = Default::default();
    let mut last = None;
    while rx.recv().is_ok() {
        // Players fire several events per change; settle before reading.
        while rx.recv_timeout(Duration::from_millis(120)).is_ok() {}
        let cur = m.GetCurrentSession().ok();
        if watch.as_ref().map(|w| &w.s) != cur.as_ref() { watch = cur.clone().and_then(|s| Watch::new(s, &tx).ok()); }
        let info = cur.and_then(|s| read(&s, &mut art).ok()).unwrap_or_default();
        if last.as_ref() != Some(&info) { cb(info.clone()); last = Some(info); }
    }
    Ok(())
}

fn read(s: &Session, art: &mut (String, Option<String>)) -> Result<MediaInfo> {
    let p = s.TryGetMediaPropertiesAsync()?.join()?;
    let play = s.GetPlaybackInfo()?;
    let c = play.Controls()?;
    let t = s.GetTimelineProperties()?;
    let (title, artist) = (p.Title()?.to_string(), p.Artist()?.to_string());
    let app = s.SourceAppUserModelId()?.to_string();
    let key = format!("{app}|{title}|{artist}");
    if art.0 != key || art.1.is_none() { *art = (key, artwork(&p).ok()); }
    let ms = |d: windows::Foundation::TimeSpan| d.Duration / 10_000;
    let start = ms(t.StartTime()?);
    Ok(MediaInfo {
        available: !title.is_empty(), app, title, artist, album: p.AlbumTitle()?.to_string(), artwork: art.1.clone(),
        playing: play.PlaybackStatus()? == Status::Playing,
        position_ms: ms(t.Position()?) - start, duration_ms: ms(t.EndTime()?) - start,
        at: t.LastUpdatedTime()?.UniversalTime / 10_000 - EPOCH_DIFF_MS,
        can_next: c.IsNextEnabled()?, can_previous: c.IsPreviousEnabled()?, can_seek: c.IsPlaybackPositionEnabled()?,
        can_toggle: c.IsPlayPauseToggleEnabled()? || c.IsPlayEnabled()? || c.IsPauseEnabled()?,
    })
}

fn artwork(p: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> Result<String> {
    let s = p.Thumbnail()?.OpenReadAsync()?.join()?;
    let n = s.Size()?;
    if n == 0 || n > 6_000_000 { return Err(Error::msg("no artwork")); }
    let r = DataReader::CreateDataReader(&s)?;
    r.LoadAsync(n as u32)?.join()?;
    let mut b = vec![0; n as usize];
    r.ReadBytes(&mut b)?;
    let img = image::load_from_memory(&b)?.thumbnail(400, 400).to_rgb8();
    let mut out = std::io::Cursor::new(vec![]);
    img.write_to(&mut out, image::ImageFormat::Jpeg)?;
    Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(out.into_inner())))
}

pub fn control(a: MediaAction) -> Result<()> {
    let s = Manager::RequestAsync()?.join()?.GetCurrentSession().map_err(|_| Error::msg("Nothing is playing"))?;
    let ok = match a {
        MediaAction::Toggle => s.TryTogglePlayPauseAsync()?.join()?,
        MediaAction::Next => s.TrySkipNextAsync()?.join()?,
        MediaAction::Previous => s.TrySkipPreviousAsync()?.join()?,
        MediaAction::Seek(ms) => s.TryChangePlaybackPositionAsync(ms.max(0) * 10_000)?.join()?,
    };
    if ok { Ok(()) } else { Err(Error::msg("The player did not accept that command")) }
}
