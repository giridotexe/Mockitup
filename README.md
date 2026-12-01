# mockitup

A clothing mockup generator: design on a 2D sewing pattern and see it live in 3D.

## Run it (Windows)

```powershell
cd mockitup
py -3 -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
cd backend
python -m uvicorn main:app --reload
```

Open http://127.0.0.1:8000. The 3D library and fonts load from the internet.

## Features

- Sewing pattern, split and 3D layouts; light and dark themes
- Image, text and square layers: move, resize, rotate, reorder, hide, duplicate, delete
- Fabric colours, gradient, collar colour and three materials
- Undo / redo, save / open projects, 3D snapshot
- Export a ZIP with one PNG per pattern piece at 72, 150 or 300 DPI

## Shortcuts

`V` select, `H` pan, arrows nudge (Shift for bigger steps), `Delete` remove,
`Ctrl+Z` / `Ctrl+Y` undo and redo. Hold Shift while rotating to snap to 15 degrees.

## Customise

| Change | File |
|---|---|
| Name, accent colour, swatches, fonts, materials | `frontend/config.js` |
| Layout and themes | `frontend/style.css` |
| Shirt pattern shape | `frontend/garment.js` |
| 3D shape, lights, hanger | `frontend/preview.js` |
| Saving and print export | `backend/main.py` |

Changing a piece's size or outline also needs matching changes to the 3D shape in `preview.js`.
To add a font, add it to the Google Fonts link in `index.html` and to `fonts` in `config.js`.

## Limits

- Runs locally for one user; there is no login. Do not expose it to the internet as it is.
- The 3D shirt is a stylised preview, not a cloth simulation.
- Export files have no seam allowance. Confirm sizes with your printer first.
