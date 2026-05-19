# tuswire

`tuswire` is a small declarative HTML library for resumable uploads with the [tus](https://tus.io/) protocol.

It wraps `tus-js-client` and lets plain HTML describe common upload behavior: selecting a file, starting an upload, pausing, resuming, cancelling, and reacting to upload lifecycle events.

The goal is to make resumable uploads feel natural in server-rendered or progressively enhanced applications, without requiring a frontend framework.

```html
<form tus-upload tus-endpoint="/files/" tus-chunk-size="16mb" tus-resume>
  <input type="file" tus-file>

  <button type="button" tus-action="start">Upload</button>
  <button type="button" tus-action="pause">Pause</button>
  <button type="button" tus-action="resume">Resume</button>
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

### Root

```html
<form tus-upload tus-endpoint="/files/">
```

- `tus-upload`: creates one upload controller for the element.
- `tus-endpoint`: required tus server endpoint.
- `tus-chunk-size`: optional chunk size, such as `16mb`.
- `tus-auto`: optionally start after file selection.
- `tus-resume`: optionally resume previous uploads.
- `tus-metadata`: optional static JSON metadata.
- `tus-headers`: optional static JSON headers.

### File

```html
<input type="file" tus-file>
```

### Actions

```html
<button type="button" tus-action="start">Upload</button>
<button type="button" tus-action="pause">Pause</button>
<button type="button" tus-action="resume">Resume</button>
<button type="button" tus-action="cancel">Cancel</button>
<button type="button" tus-action="reset">Reset</button>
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

## Project Status

This repository is at the planning/scaffolding stage.
