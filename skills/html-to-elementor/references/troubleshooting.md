# When something does not match

| What you see | Usual cause | What to do |
|---|---|---|
| Everything below a point is shifted by the same amount | The first moved text marks the spot: a theme margin, or a line that wraps differently | Look at that element in both images |
| Text wraps one word earlier or later | A different font file: italic missing in the design, or the font is not on Google Fonts | Load the same font on both sides |
| Font is right in the design, plain in WordPress | Custom font file | Add it under Elementor > Custom Fonts (Pro) or with a font plugin, using the same name |
| Table has extra borders | Theme table styles | Already reset by the converter; check for plugin CSS |
| "has no setting" in the dry run | Older or newer Elementor than expected | Update Elementor, or remove that key. Unknown keys are ignored by Elementor, not harmful |
| Page looks unstyled | Cached CSS | Elementor > Tools > Clear Files & Data, then clear the cache plugin and CDN |
| Icons or effects missing | Published without an administrator, so WordPress removed the HTML | Run again with `--user=<admin id>` |
| Section missing | Hidden at all three widths, or created by a script after load | Make it visible in the HTML and convert again |
| WP-CLI runs out of memory | Many plugins | `php -d memory_limit=1G $(which wp) ...` |
| Sideways scroll on phones | A fixed width in the design | `compare.json` shows whether the design has it too. If so, fix the design |
| Snapshot works but the live page differs | Cache or optimiser plugin | Compare the live URL after clearing caches |
