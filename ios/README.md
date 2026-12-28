# We Are Contra Costa for iPhone

A native app (Swift and Metal). It draws the county itself; it is not the website in a frame. It reads the website's own files:
`tpk_naip/` (photo and heights), `lite/` (outline, water, shadows) and `coin/` (the seal's pictures).

- Open `WeAreContraCosta.xcodeproj` in Xcode 16 or later and run it. The whole repository must be there: `prepare.sh` copies the map into the app as it builds.
- `App/Tiles.swift` chooses, loads and lets go of map squares; `Camera.swift` moves the view; `Seal.swift` is the opening; `Shaders.msl` is all the drawing.
- `App/Panels/` is everything over the map: `Board.swift` holds what is chosen (tab, year, story, layers); `Menu`, `TimeBar` and `Card` show it; `Overlay.swift` puts its lines, areas, pins and names on the map (`Lines.swift`, `Names.swift`). `Stories.swift` reads the website's `news.json`, `categories.json` and `bounds/`. Sizes and colors follow `phone.css`.
- `App/History/` reads the website's old maps (`hist/`, `hist_dz.png`, `map1900_2k.png`) for the year on the bar. `Rewind.swift` is its opening, where time runs back for 16 seconds (`rewind()` in the website's `weather.js`, without its planets), and the stars that stay (`stars.bin`, `moon.jpg`).
- `Data/` holds the files made for the app: `seal.bin` (`tools/make_seal.py`), `wall.astc` (`tools/bake_wall.cjs`, then `tools/make_wall.py`) and `fonts/`, the website's typefaces (Open Font License) in a form iPhones read (`tools/make_fonts.py`).
- To measure, launch with `-stats YES` (prints speed and memory every 2 s), `-tour YES` (flies a fixed path), `-nointro YES`, `-view x,z,distance,tilt,turn`. To see one state, add `-tab News|History`, `-year 1850`, `-story <id> -full YES`, `-menu News|History`, `-list layers|key`. History then opens without its animation; `-rewind YES` plays it, `-rewindat 0.5` stops it at that share of the way.
- Nothing in this folder is published on the website (`.github/workflows/pages.yml` removes it first).

## Another map on the same ground (History)

`Renderer.show(source)` changes the map to a `GroundSource` (Tiles.swift), `show(nil)` goes back to today's photo. The source makes finished squares on the same grid as `tpk_naip` (same corner, 82 km at level 0). The map on screen stays until every square of the view is ready, then the whole map dissolves into the new one over 1.5 s. Its colors are not changed on the way to the screen; only light and shadow act on them (`oldGround` in Shaders.msl). `Renderer.overlay` draws lines and shapes on top.
