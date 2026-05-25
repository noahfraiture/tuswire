# tuswire

`tuswire` is a small declarative HTML library for resumable uploads with the [tus](https://tus.io/) protocol.

It wraps `tus-js-client` and lets plain HTML describe common upload behavior: selecting a file, starting an upload, pausing, resuming, cancelling, and reacting to upload lifecycle events.

The goal is to make resumable uploads feel natural in server-rendered or progressively enhanced applications, without requiring a frontend framework.

```html
<form tus-upload tus-endpoint="/files/" tus-chunk-size="16mb" tus-resume-previous>
  <input type="file" tus-file>

  <button type="button" tus-start>Upload</button>
  <button type="button" tus-pause>Pause</button>
  <button type="button" tus-resume>Resume</button>
</form>
```

`tuswire` emits native DOM events, so it can compose with vanilla JavaScript, Alpine, htmx, or any other library that can listen to browser events.

```js
const form = document.querySelector("[tus-upload]");

form.addEventListener("tus:complete", (event) => {
  console.log("Uploaded:", event.detail.uploadUrl);
});

form.addEventListener("tus:error", (event) => {
  console.error(event.detail.error);
});
```

## Initial Goals

- Provide declarative HTML bindings for `tus-js-client`.
- Keep the library framework-independent.
- Use native DOM events as the integration layer.
- Support plain HTML, Alpine, htmx, and vanilla JavaScript without adapters.
- Start with file selection, start, pause, resume, cancel, reset, and lifecycle events.
- Leave progress UI and advanced bindings for a later milestone.

## Planned API

The API has two separate concepts:

- Command attributes use hyphenated names such as `tus-start`.
- Lifecycle events use colon names such as `tus:start`.

This keeps command triggers and event notifications distinct.

### Root

```html
<form tus-upload tus-endpoint="/files/" tus-resume-previous>
```

- `tus-upload`: creates one upload controller for the element.
- `tus-endpoint`: required tus server endpoint.
- `tus-chunk-size`: optional chunk size, such as `16mb`.
- `tus-auto`: optionally start after file selection.
- `tus-resume-previous`: optionally look for a previous upload and resume from it.
- `tus-metadata`: optional static JSON metadata.
- `tus-headers`: optional static JSON headers.

### File

```html
<input type="file" tus-file>
```

### Actions

Action attributes mark activatable elements that should run an upload command.

Supported activatable elements are:

- `<button>`
- `<a href="...">`
- `<input type="button">`
- `<input type="submit">`
- `<input type="reset">`
- `<input type="image">`

```html
<button type="button" tus-start>Upload</button>
<button type="button" tus-pause>Pause</button>
<button type="button" tus-resume>Resume</button>
<button type="button" tus-cancel>Cancel</button>
<button type="button" tus-reset>Reset</button>
```

The command attributes are:

- `tus-start`: start the selected file upload.
- `tus-pause`: pause the current upload.
- `tus-resume`: resume the current paused upload.
- `tus-cancel`: cancel and terminate the current upload.
- `tus-reset`: reset the controller state.

`tus-resume` is only the resume command. Previous upload restoration is configured on the root with `tus-resume-previous`.

### JavaScript Commands

The framework-independent JavaScript command API accepts an element or event so the library can find the nearest `[tus-upload]` controller.

```js
tuswire.start(elementOrEvent);
tuswire.pause(elementOrEvent);
tuswire.resume(elementOrEvent);
tuswire.cancel(elementOrEvent);
tuswire.reset(elementOrEvent);
```

Examples:

```html
<button x-on:click="tuswire.start($event)">Upload</button>
<div hx-on:htmx:before-request="tuswire.start(event)"></div>
```

Framework-specific helpers such as Alpine magic properties are not part of the initial API.

### Browser Setup

Bundlers can import the ESM package entry:

```js
import { watch } from "tuswire";

watch();
```

ESM imports do not bind the DOM on their own. Call `watch()` or `bindUpload()` explicitly from application code.

Direct browser usage can load the standalone bundle. It exposes the global `tuswire` object and starts watching the document automatically:

```html
<script defer src="/dist/tuswire.global.js"></script>

<form tus-upload tus-endpoint="/files/">
  <input type="file" tus-file>
  <button type="button" tus-start>Upload</button>
</form>
```

### Events

`tuswire` dispatches bubbling `CustomEvent`s from the upload root:

- `tus:selected`
- `tus:start`
- `tus:pause`
- `tus:resume`
- `tus:complete`
- `tus:error`
- `tus:cancel`
- `tus:reset`

Events are notifications, not commands. For example, `tus-start` is the command attribute, while `tus:start` is the event emitted when the start command runs.

Event details should include useful context such as:

```js
{
  state,
  file,
  upload,
  uploadUrl,
  error,
  message
}
```

## Development

Run browser integration tests with:

```sh
pnpm exec playwright install chromium firefox
pnpm test:integration
```

The integration suite runs in Chromium and Firefox. It starts a small static fixture server and also uploads against tusd. Set `TUSD_BIN=/path/to/tusd` to use an existing binary; otherwise the test starts the pinned Go module `github.com/tus/tusd/v2/cmd/tusd@v2.9.2`.

## Project Status

The initial controller, action binding, upload actions, package build, and browser integration tests are implemented.
