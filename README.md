# HTML to Elementor: a Claude skill

Turn an HTML design, a landing page or a Claude-made mockup into a **real WordPress Elementor page** that you can edit by clicking on it. Then measure how close it is to the design on desktop, tablet and phone.

![The HTML design on the left, the Elementor page on the right](media/design-vs-elementor.jpg)
*Left: the HTML design. Right: the Elementor page this skill made from it.*

**Step-by-step guide:** [How to convert HTML to Elementor and keep it editable](https://sitedigicraft.com/blog/convert-html-to-elementor)

## Install

In Claude Code:
```
/plugin marketplace add sitedigicraft/html-to-elementor
/plugin install html-to-elementor@sitedigicraft-html-to-elementor
```
Or copy the folder `skills/html-to-elementor` into `~/.claude/skills/`.

## Use it

> Convert landing.html to an Elementor page on my site, as a draft.

> This Elementor page does not match my mockup. Find out what is off and fix it.

## What makes it different

- **Native widgets.** Headings, text, buttons, images and containers, not one big HTML block.
- **Three screen sizes.** Sizes, gaps and columns are measured at 1440, 820 and 390 px and saved as Elementor's own desktop, tablet and mobile settings.
- **Measured, not guessed.** A script compares every line of text, its position, its style and the picture, and shows both pages side by side.
- **Safe to run.** New pages are drafts. Replacing a page makes a backup first, and one command brings it back.
- **No extra plugins.** It works with free Elementor and WP-CLI.

## Results

Measured on 1 January 2027 with WordPress 7.2, Elementor 4.4.6 and the Hello theme. Both designs are in `examples/`.

| Design | Native widgets | Text in place | Visual match: desktop / tablet / phone |
|---|---|---|---|
| Dental clinic page | 97.6% (the form stays HTML) | 100% | 99.6% / 100% / 89.4% |
| Studio page with floats, a table and a rotated badge | 100% | 100% | 99.8% / 99.9% / 96.1% |

We also tried a live, heavily animated company homepage with about 1,300 elements. Every widget was native and 97% of the text was kept, but the visual match was only 74 to 79%. Pages like that need manual work afterwards.

## Limits

Sliders, tabs, menus and other scripted parts are not carried over. Forms need a form plugin. Effects that free Elementor cannot do are kept as CSS in one widget named "Design extras". Convert only designs you own or may use.

## What it runs and what it touches

- Needs Node.js 22+, Chrome, Edge or Chromium, and WP-CLI to publish. It installs nothing.
- `convert.mjs` and `compare.mjs` open the design and your page in a local headless browser with a temporary profile. The pages load their own fonts and images, as in any browser.
- `publish.php` runs inside your WordPress through WP-CLI. It writes one page, imports the design's images into the Media Library, and saves a backup file before it replaces a page.
- Nothing is sent to us or to any other service. There is no tracking.

## Help and licence

Found a case that fails? Open an issue with the smallest example that shows it.

MIT licence. Made by [SiteDigiCraft](https://sitedigicraft.com), a web design and development company. This is an independent project, not affiliated with or endorsed by WordPress, Elementor or Anthropic.
