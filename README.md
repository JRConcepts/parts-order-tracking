# Parts Order Tracking

Read-only list of part shipments. Anyone with the link can view it. There is no sign-in.

## Run

```bash
npm run build
npm test
npm start
```

Open http://127.0.0.1:4173. Set `PORT` to use another port.

`npm run build` writes a static copy to `dist/`. Asset paths are relative, so the same files work at the site root and at a project path such as `/parts-order-tracking/`.

`npm start` checks `data/parts.txt`, then serves the page. The page reads that file again on each load, so a refresh picks up new lines without a rebuild.

## Add an order

Append one line at the end of `data/parts.txt`, under `@@ORDERS`:

```
order_ref|part|qty|carrier|tracking|date|sales_order|invoice|mu|shipper_ref|source_index|note_index
```

Twelve fields, separated by pipes, with no trailing pipe. `carrier` is `UPS`, `FedEx`, exactly `Tail load (overnight stock truck)`, or empty when the source left it blank. Dates are `MM/DD`, or `MM/DD/YYYY` when the year matters.

Example (not a real order):

```
R100|0000000000|1|UPS|1Z999AA10123456784|12/18|SO000000001||8AAA0001|T000001|0|0
```

Tail load, for a part that ships on the overnight stock truck and has no tracking number:

```
|0000000000|1|Tail load (overnight stock truck)||12/18|SO000000002|100001|||0|0
```

`source_index` and `note_index` point at the numbered lines under `@@SOURCES` and `@@NOTES`. Use note `0` when there is nothing to add. To add a note, append the next number under `@@NOTES`:

```
8|Note text on one line
```

UPS and FedEx tracking numbers link to that carrier's tracking page. Any other value is shown as text.

## GitHub Pages

Pushing `main` runs `.github/workflows/pages.yml`. That workflow tests, builds `dist/`, and deploys it with GitHub Pages actions. The public page is https://jrconcepts.github.io/parts-order-tracking/ once the public repo `JRConcepts/parts-order-tracking` exists and Settings > Pages > Source is GitHub Actions.

## Tests

`npm test` checks the shipped list (219 lines), search, carrier filters, sorting, and tracking links. After you add or edit lines on purpose, update the expected count and hashes in `test/parts.test.js`.
