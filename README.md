# Parts Order Tracking

Shared list of part shipments for the parts team. One username and password protect every page and the order list. Received and archived marks are shared by everyone who is signed in.

## Vercel

Use the free Hobby plan. Create a project from this repo and set:

| Setting | Value |
| --- | --- |
| Framework preset | Other |
| Install command | `npm install` |
| Build command | `npm run build` |
| Output directory | Leave this empty. |

`npm run build` checks `data/parts.txt` and does not write a static site. Leaving the output directory empty keeps the `api/` functions and keeps `data/parts.txt` off the public web. An output directory of `public`, `dist`, or the repo root would publish files as a static site.

In the project settings, add these environment variables for Production. The plain username and password never go in the repo or the browser. Store only their hex SHA-256 digests:

- `AUTH_USERNAME_SHA256`
- `AUTH_PASSWORD_SHA256`
- `SESSION_SECRET`
- `BLOB_READ_WRITE_TOKEN`

Create the digests from the exact text, with no extra newline:

```bash
node -e "process.stdout.write(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'your-username'
node -e "process.stdout.write(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'your-password'
node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))"
```

`SESSION_SECRET` is the third command. It must be at least 16 characters. The app uses it to sign an httpOnly session cookie that lasts 30 days. On Vercel the cookie is also `Secure`.

For the marks, create a **private** Blob store on the Hobby plan and connect it to this project. Connecting the store sets `BLOB_READ_WRITE_TOKEN`. The app stores one JSON object, `parts-order-marks.json`. Use that private store only. Do not add a database or any other paid add-on.

The sign-in page is `/login`. After a good password, the order list loads from `GET /api/parts`. `POST /api/marks` updates received and archived state. Log out is the button in the header.

If GitHub Pages was enabled for an earlier deployment, turn it off under Settings → Pages. This repo no longer has a Pages workflow, and the order list must not stay on the old public URL.

## Run locally

```bash
export AUTH_USERNAME_SHA256="$(node -e "process.stdout.write(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'your-username')"
export AUTH_PASSWORD_SHA256="$(node -e "process.stdout.write(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" 'your-password')"
export SESSION_SECRET="$(node -e "process.stdout.write(require('crypto').randomBytes(32).toString('base64'))")"
npm start
```

Open http://127.0.0.1:4173. Set `PORT` to use another port.

Without `BLOB_READ_WRITE_TOKEN`, local marks are stored in `.data/marks.json`. That file is only on this machine. Set the token in the environment when you want the local server to use the same Blob store as Vercel.

## Received and archived

Each line has a Received checkbox. Checking it records the time. It does not record who clicked it. A received line can be archived. Archived lines stay out of the main list until Show archived is on, and Unarchive puts a line back. Archive all received archives every line that is received and not already archived.

Marks are keyed by the line's order ref, part, tracking number, and shipper ref. If that combination already appeared earlier in the file, the later copy also uses its line index. Appending a line does not change ids that are already stored. Editing those four fields gives the line a new id, so an old mark will not follow it.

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

`npm start` reads `data/parts.txt` on each request, so a local refresh shows a new line. On Vercel the file is part of the deployment, so push the change and let the project deploy before the new line shows up.

## Tests

`npm test` checks the shipped list (219 lines), search, carrier filters, sorting, tracking links, line ids, sign-in, and received/archive marks. After you add or edit lines on purpose, update the expected count and hashes in `test/parts.test.js`.
