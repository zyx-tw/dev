# Changelog

## [0.2.0](https://github.com/zyx-tw/dev/compare/v0.1.1...v0.2.0) (2026-12-19)


### Features

* **mcp:** refuse blurred pictures, look-alike pictures and wordy comparison pages ([#36](https://github.com/zyx-tw/dev/issues/36)) ([a83f83c](https://github.com/zyx-tw/dev/commit/a83f83c4c4e08a8432017eec4145c7eb028099a0))


### Bug fixes

* **corners:** keep the top corners fixed over a solid band on pages that scroll ([#34](https://github.com/zyx-tw/dev/issues/34)) ([d2e1201](https://github.com/zyx-tw/dev/commit/d2e1201bbe7280cd06720f7042756cc7327f8362))
* **corners:** scroll the corners away instead of a fixed edge fade ([#32](https://github.com/zyx-tw/dev/issues/32)) ([2c4d224](https://github.com/zyx-tw/dev/commit/2c4d2241b5a3d0a887ca0ff95a48e4771e22b5cd))
* **mcp:** a relation map is a report, and a shade apart is not the same picture ([#38](https://github.com/zyx-tw/dev/issues/38)) ([830c6b6](https://github.com/zyx-tw/dev/commit/830c6b638062b43f99100a985054934339a0cf37)), closes [#35](https://github.com/zyx-tw/dev/issues/35)

## [0.1.1](https://github.com/zyx-tw/dev/compare/v0.1.0...v0.1.1) (2026-12-11)


### Bug fixes

* **page:** take the video save and list label fixes from ui.zyx.tw ([#29](https://github.com/zyx-tw/dev/issues/29)) ([ea68442](https://github.com/zyx-tw/dev/commit/ea684426bcf56cdfd612169b3049e5dc849b7d4e))

## [0.1.0](https://github.com/zyx-tw/dev/compare/v0.0.1...v0.1.0) (2026-12-11)


### Features

* **page:** video blocks, with size and length read from the MP4 ([#24](https://github.com/zyx-tw/dev/issues/24)) ([26ee79e](https://github.com/zyx-tw/dev/commit/26ee79e519afd7ebf7e69386eb0f295c290ca47c))


### Bug fixes

* **page:** a video is no taller than 70% of the window (ui[#40](https://github.com/zyx-tw/dev/issues/40)) ([#26](https://github.com/zyx-tw/dev/issues/26)) ([ea291ce](https://github.com/zyx-tw/dev/commit/ea291ce49dc0e0f702c6f6b527f4b1e3902266f7))
* **page:** a video keeps the page's margins on a phone ([#27](https://github.com/zyx-tw/dev/issues/27)) ([10b124f](https://github.com/zyx-tw/dev/commit/10b124f2a43459c7fb1d8d1a2a8c1260c479c4a6))


### Performance

* **page:** pan and zoom restyle 2 elements, and veil the canvas under the trail ([#28](https://github.com/zyx-tw/dev/issues/28)) ([64672f8](https://github.com/zyx-tw/dev/commit/64672f86d16a427a1667f4926a2f384bc342ba43))

## [0.0.1](https://github.com/zyx-tw/dev/compare/v0.0.1...v0.0.1) (2026-12-10)


### Features

* a frame of a site that refuses to be framed becomes a link card ([#14](https://github.com/zyx-tw/dev/issues/14)) ([20ba640](https://github.com/zyx-tw/dev/commit/20ba6403a8db922b1cbb6e0c82e514ea64a03721))
* deploy to VM 117 through land, behind the gateway's fallback to the old site ([#3](https://github.com/zyx-tw/dev/issues/3)) ([4302cc5](https://github.com/zyx-tw/dev/commit/4302cc542b89af889e3cad8315e3e3d86a00da24))
* draw pages in the v1 format and pass other paths to the old site ([#1](https://github.com/zyx-tw/dev/issues/1)) ([f40ef42](https://github.com/zyx-tw/dev/commit/f40ef42b8e5401080be14da4e8cb8104fae75cf9))
* every page is a canvas of blocks and lines ([#10](https://github.com/zyx-tw/dev/issues/10)) ([3289c08](https://github.com/zyx-tw/dev/commit/3289c087575ca2d4fa3ff22f6e671689229aca9f))
* initial commit ([8671731](https://github.com/zyx-tw/dev/commit/86717311977cf056d1c4da3d5259190654f415af))
* MCP tools to write pages (list, read, write, put, remove) ([#2](https://github.com/zyx-tw/dev/issues/2)) ([9040080](https://github.com/zyx-tw/dev/commit/9040080afb125b9bcbfda71305e26e0f9f812345))
* **page:** blocks fit their content, pages open on their entry block ([#19](https://github.com/zyx-tw/dev/issues/19)) ([09ba909](https://github.com/zyx-tw/dev/commit/09ba909b3779f92f5c6c365fd9996f54a0a58cf2))
* **page:** the tree carries each picture's size, so pictures show whole ([#20](https://github.com/zyx-tw/dev/issues/20)) ([9e1849a](https://github.com/zyx-tw/dev/commit/9e1849a6b7977b83c78cdc9468a1d84e06382e68))
* serve the old site's files from a read-only legacy service ([#7](https://github.com/zyx-tw/dev/issues/7)) ([19b1859](https://github.com/zyx-tw/dev/commit/19b18593c3ab9cf086618f769c8b05135d14f6f9))
* stored files answer Range requests with 206, so Safari plays videos ([#17](https://github.com/zyx-tw/dev/issues/17)) ([f4f241c](https://github.com/zyx-tw/dev/commit/f4f241cf2a5cd4f21f35e04895f026169e8c6016))
* warn when a page's HTML does not use the ui.zyx.tw kit ([#12](https://github.com/zyx-tw/dev/issues/12)) ([63ffb78](https://github.com/zyx-tw/dev/commit/63ffb787a8fe476096f67c3b8cf99cd0d2d74e31))


### Bug fixes

* canvas pages fill the screen under the corners ([#5](https://github.com/zyx-tw/dev/issues/5)) ([b1273f0](https://github.com/zyx-tw/dev/commit/b1273f0499f943b4f8781a9091b4354ba583edbd))
* **check:** flag Markdown images in text blocks, which never load ([#21](https://github.com/zyx-tw/dev/issues/21)) ([0dbd0e4](https://github.com/zyx-tw/dev/commit/0dbd0e4f0eb40672ad78cecb58cc945072522b33))
* open pages follow every write, a put reloads an HTML page ([#13](https://github.com/zyx-tw/dev/issues/13)) ([f929544](https://github.com/zyx-tw/dev/commit/f929544185fa06ea2b4e112fc5883fd0d4e0c5ef)), closes [#11](https://github.com/zyx-tw/dev/issues/11)
* remove the Source link from page headers ([#4](https://github.com/zyx-tw/dev/issues/4)) ([9071379](https://github.com/zyx-tw/dev/commit/907137957f6434f62e1e4f82ea7e87f44d225d8f))
* scrolling inside a block scrolls the block, never the canvas ([#16](https://github.com/zyx-tw/dev/issues/16)) ([a97d6bf](https://github.com/zyx-tw/dev/commit/a97d6bf29e71de8b1b0c71fe0fd0fadcb1e58184))


### Continuous integration

* align with the house repo standard ([#22](https://github.com/zyx-tw/dev/issues/22)) ([a754f26](https://github.com/zyx-tw/dev/commit/a754f26266e8ac4b6ff481d9e45fbb235c009f20))
