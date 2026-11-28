# overlap
**Live: [https://benbees27.github.io/overlap/](https://benbees27.github.io/overlap/)**

Find a meeting time that works across time zones. Add your team's cities, set everyone's working hours, and overlap shows the hours that suit everyone. Then it writes the invite for you.

![overlap](docs/screenshot.jpg)

## Features

- Add people by **city** ("Bangalore", "San Francisco", "São Paulo") or IANA zone; 400+ zones plus aliases for big cities that share a zone
- Per-person working hours, including **overnight shifts** (22:00–06:00)
- 24-hour grid per person, coloured by working hours, awake (07–22) and night, with half-hour zones (India, Newfoundland) and **day markers** (+1d / −1d)
- **Best times**: the longest stretches where everyone is working, or if there are none, the least-bad hours where nobody is asleep
- Click any hour to get every attendee's local time, then **Copy**, **Google Calendar** or **Download .ics**
- **The URL is the plan**: share the link and your team sees the same grid. Nothing is stored on a server.

## Correct across daylight saving

All time math goes through `Intl.DateTimeFormat` (the browser's IANA database), never hard-coded offsets:

- `offsetMinutes(tz, instant)` reads the wall clock in that zone and diffs it against UTC
- `zonedToUtc` converts a wall time back to an instant with a two-pass correction that settles at DST edges
- `daySlots` builds the actual hours of a calendar day, so **DST change days really have 23 or 25 hours** (tested for New York and London 2026)

## Run / deploy

```
npm start      # python -m http.server 8792 → http://127.0.0.1:8792
npm test       # offsets, DST-length days, overlap analysis, .ics output, city search, share-link validation
```

Static site with no build step and no dependencies. Deploy anywhere that serves files.
