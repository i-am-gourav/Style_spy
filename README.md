# Style Spy

A lightweight Chrome extension (Manifest V3) for inspecting website colours and fonts, copying styling values, saving named style kits locally, and exporting CSS variables.

## Features

- **Inspect Colours**: Displays the top colours used on the active webpage with swatches, HEX codes, and approximate frequency ranking. Click any swatch to copy its HEX code.
- **Inspect Fonts**: Shows the main font families used on the page along with font weight and size for headings, body text, and any currently selected text. Click any card to copy the font info.
- **Save Style Kits**: Save the extracted colours and fonts with a custom name into local browser storage (`chrome.storage.local`).
- **Export CSS Variables**: Copy or download any saved style kit as a `:root` CSS variables stylesheet.

## Installation (Chrome)

1. Open Google Chrome and navigate to `chrome://extensions/`.
2. Enable **Developer mode** using the toggle in the top-right corner.
3. Click **Load unpacked**.
4. Select the `Style_spy` folder containing `manifest.json`.
5. Pin **Style Spy** from the extensions puzzle icon in the Chrome toolbar for quick access.

## Usage

1. Open any regular website (internal `chrome://` pages cannot be inspected by extensions).
2. Click the **Style Spy** icon in the toolbar.
3. Click any colour swatch to copy its HEX code, or click any font card to copy its CSS font declaration.
4. Enter a name at the bottom and click **Save** to store the style kit.
5. Switch to the **Saved Kits** tab to copy CSS variables or download a `.css` file.
