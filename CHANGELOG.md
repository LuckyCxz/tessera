# Changelog

## 0.5.0 (2027-01-02)

- The top bar is now a notch. Hover over it for music, notifications, reminders, clipboard history and quick controls. Turn it on in Settings, Notch and notifications
- Messages pop out of the notch. Click a Discord message to open that exact chat. Notifications from other apps open the app
- Discord messages show a Discord icon in your theme's colours
- Choose the notch's shape, size, roundness, colour and tabs
- Do not disturb keeps messages in the notch without showing pop-ups

## 0.4.2 (2027-01-01)

- Six moving wallpapers need much less graphics work: Quiet hills, Fjord, Daylight, Contours, Northern lights and Prism. Tessera draws fewer full frames and blends smoothly between them
- In a test with Quiet hills, Tessera used 40% less of the graphics card while the wallpaper was visible. It used about 10 MB more memory, because blending keeps two extra pictures
## 0.4.1 (2027-01-01)

- Uses less memory: the dock, widgets and settings window now share one process. In a test this saved 32 MB with the settings window closed and 56 MB with it open
- Uses less of your graphics card: a moving wallpaper now pauses on a display while a maximised window covers it, and carries on when you can see it again
- The small preview on the Desktop page only moves while you are using Tessera's window
- Tessera tells you when another app has taken the search shortcut, so you can choose a new one
- New installs use Ctrl+Shift+Space for search, because Claude also uses Ctrl+Alt+Space. Your own shortcut stays as it is

## 0.4.0 (2027-01-01)

- Music widget: the song that is playing, with controls, as a card, a full cover or a spinning record
- Lyrics widget that follows the song. Lyrics stay off until you turn them on in Settings, Privacy
- Volume widget to change or mute the sound
- Focus timer with breaks, and a notification when time is up
- World clock for up to four cities
- Time progress: how far you are into the day, week, month and year
- Photos: pictures you imported as wallpapers, changing on a click or on a timer

## 0.3.1 (2027-01-01)

- The dock stays on screen unless you ask it to hide. Hiding is now one choice on the Dock page. If you liked it sliding away from windows, choose "Hide when a window needs the space"
- Opening an app you keep in the dock lights up its icon instead of adding a second one. This fixes Chrome, File Explorer, Discord, Steam and Claude, among others
- Apps from the Microsoft Store and similar installers show their real name and icon in the dock
- Tessera's own dock no longer shows up as an open app
- Running the installer yourself now adds a Tessera icon to your desktop

## 0.3.0 (2027-01-01)

- Tessera checks for updates when it starts, shows what changed, and updates itself when you say yes
- You can update later, skip a version, or turn the check off in Settings, About and updates
- Updates are signed, and Tessera refuses any that are not
- Terms of use and a privacy page, shown on first start and in Settings

## 0.2.0 (2027-01-01)

- The dock can replace the Windows taskbar: open apps, Start, clock, quick settings, and a button that brings the real taskbar back for tray icons
- The dock no longer always stays on top. It slides away when a window needs the space; it can also stay behind windows or on top
- Right-click a dock icon to pick or close windows, pin or remove it
- Clicking an open app switches between its windows or minimises it

## 0.1.0 (2027-01-01)

First working build.

- Desktop editor with a live miniature of each monitor; 12 widgets; snapping, locking, layering, saved layouts
- Eight live scenes; image, GIF and video import; playlists; schedules; per-monitor choice; restore of the original wallpaper
- Dock, music window, top bar with notifications, search palette
- Planner, file search, recent files, clipboard history, canvas and mood boards
- System controls, gaming mode
- Eight themes, theme editor, validated import and export
- Settings, backup and restore, per-module supervision, Windows installer
