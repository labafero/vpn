# OBS plugin template build modules

The `common/` and `windows/` CMake modules in this directory are copied from
[`obsproject/obs-plugintemplate`](https://github.com/obsproject/obs-plugintemplate)
at commit `3e7d7ac3b5342cd7d9b88890b9c70b472d1520fc` and are distributed under
GPL-2.0. The upstream license is included as
[`../LICENSE.obs-plugintemplate`](../LICENSE.obs-plugintemplate). They implement
the OBS project's documented dependency bootstrap for `libobs`,
`obs-frontend-api`, and Qt on Windows.
