# Credits

## Lucide

The logo mark (`chart-spline`, in `assets/logo.svg`, the PNG icons in `assets/` and `favicon.ico`)
and the interface icons (`js/icons.js`) are from [Lucide](https://lucide.dev) v0.460.0
(<https://github.com/lucide-icons/lucide>), used under the ISC License. The logo places the
unmodified mark, in white, on a violet rounded square.

```
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT).
All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any purpose with or without
fee is hereby granted, provided that the above copyright notice and this permission notice appear
in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS
SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE
AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT,
NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## Firebase JavaScript SDK

`vendor/firebase/` holds three files of the [Firebase JavaScript SDK](https://github.com/firebase/firebase-js-sdk)
version 13.4.0, copyright Google LLC, used under the
[Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0). The licence text is in
`vendor/firebase/LICENSE` (which also covers the protobuf library inside it, under BSD-3-Clause), and the two small changes made to the files are listed in
`vendor/firebase/README.md`.
The files are loaded only when someone signs in to sync.

## Everything else

The rest of the app (code, styles, colour choices, wording) was written for this project and uses
no other third-party material: no fonts or images, no other libraries, and no services apart from
Firebase for people who choose to sync.
