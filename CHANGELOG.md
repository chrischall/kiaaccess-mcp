# Changelog

## [2.2.1](https://github.com/chrischall/kiaaccess-mcp/compare/v2.2.0...v2.2.1) (2026-12-23)


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils to 3.17.1 ([#178](https://github.com/chrischall/kiaaccess-mcp/issues/178)) ([a959b0f](https://github.com/chrischall/kiaaccess-mcp/commit/a959b0f2804ec122f6e0eb1cd51e47420ef7680a))
* **deps:** bump @modelcontextprotocol/server from 2.5.0 to 2.6.0 in the production-dependencies group ([#175](https://github.com/chrischall/kiaaccess-mcp/issues/175)) ([2da1b51](https://github.com/chrischall/kiaaccess-mcp/commit/2da1b51b3eb9a3091fa34363a4e180b6d6d2fc2d))

## [2.2.0](https://github.com/chrischall/kiaaccess-mcp/compare/v2.1.0...v2.2.0) (2026-12-18)


### Features

* answer "is the car locked, and is anything on?" for every car with a brief view ([#173](https://github.com/chrischall/kiaaccess-mcp/issues/173)) ([cb7eb72](https://github.com/chrischall/kiaaccess-mcp/commit/cb7eb723354c6c6d0e45a828e0f01201b65adc73))


### Bug Fixes

* adopt mcp-utils 3.13 shared kit (brief view, mint hints, bridge port) ([#170](https://github.com/chrischall/kiaaccess-mcp/issues/170)) ([10458c5](https://github.com/chrischall/kiaaccess-mcp/commit/10458c59ee195d4237fb64a3c73aec2670c276b9))
* **deps:** bump @chrischall/mcp-utils ([#162](https://github.com/chrischall/kiaaccess-mcp/issues/162)) ([26bff64](https://github.com/chrischall/kiaaccess-mcp/commit/26bff640ffc579ec2ecd6acc3e37a2a16917c60c))
* **deps:** bump cross-spawn ([#169](https://github.com/chrischall/kiaaccess-mcp/issues/169)) ([2f952b6](https://github.com/chrischall/kiaaccess-mcp/commit/2f952b63e84fcdde4f450c33ec9efb3711e2398c))
* **deps:** bump the production-dependencies group across 1 directory with 2 updates ([#172](https://github.com/chrischall/kiaaccess-mcp/issues/172)) ([8b0da33](https://github.com/chrischall/kiaaccess-mcp/commit/8b0da33a6b953d878a87473c1146e2f01f20bc7f))
* **deps:** bump the production-dependencies group with 2 updates ([#164](https://github.com/chrischall/kiaaccess-mcp/issues/164)) ([c5f8866](https://github.com/chrischall/kiaaccess-mcp/commit/c5f8866a827c0088efc9b55be1745d594e4afc83))

## [2.1.0](https://github.com/chrischall/kiaaccess-mcp/compare/v2.0.1...v2.1.0) (2026-11-04)


### Features

* context-group hints ([#160](https://github.com/chrischall/kiaaccess-mcp/issues/160)) ([3334c10](https://github.com/chrischall/kiaaccess-mcp/commit/3334c10bc072c0b9fce2d2d07088f2fac49e7605))


### Bug Fixes

* **deps:** bump @chrischall/mcp-utils ([#159](https://github.com/chrischall/kiaaccess-mcp/issues/159)) ([7efd226](https://github.com/chrischall/kiaaccess-mcp/commit/7efd226bd988061f8d72caf30987b7f8bb2eb4c9))
* **deps:** bump the production-dependencies group with 3 updates ([#152](https://github.com/chrischall/kiaaccess-mcp/issues/152)) ([7320801](https://github.com/chrischall/kiaaccess-mcp/commit/732080144864e47deb56612281334464e553888e))
* **deps:** bump the production-dependencies group with 3 updates ([#157](https://github.com/chrischall/kiaaccess-mcp/issues/157)) ([1b90d69](https://github.com/chrischall/kiaaccess-mcp/commit/1b90d69303ae333527a51ff9fd4de14882753598))


### Documentation

* **mint:** add sample prompts for the public catalog ([#154](https://github.com/chrischall/kiaaccess-mcp/issues/154)) ([4e35f38](https://github.com/chrischall/kiaaccess-mcp/commit/4e35f38eff488a6c315148af9e9ade02dd5c925c))
* **mint:** fit the catalog summary within 200 characters ([#155](https://github.com/chrischall/kiaaccess-mcp/issues/155)) ([b4f9016](https://github.com/chrischall/kiaaccess-mcp/commit/b4f90169032484e43e39f88ecc675b6165cda418))

## [2.0.1](https://github.com/chrischall/kiaaccess-mcp/compare/v2.0.0...v2.0.1) (2026-10-14)


### Bug Fixes

* **deps:** bump the production-dependencies group with 3 updates ([#147](https://github.com/chrischall/kiaaccess-mcp/issues/147)) ([04f3a1e](https://github.com/chrischall/kiaaccess-mcp/commit/04f3a1e0bc3f328039232448923eb00055e7966d))

## [2.0.0](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.5...v2.0.0) (2026-10-09)


### ⚠ BREAKING CHANGES

* kia_export_refresh_token is gone. Sign in with the normal MFA tools (kia_start_login, kia_send_otp, kia_verify_otp) on each machine that runs the server. For a remote deployment that cannot read an OTP, bootstrap on a machine that can, then copy `rmtoken` from ~/.kiaaccess-mcp/session.json into KIA_RMTOKEN yourself (with the same KIA_DEVICE_ID), outside any conversation.
* **commands:** kia_lock_doors, kia_unlock_doors, kia_start_climate, kia_stop_climate, kia_charge_targets, kia_start_charge, kia_stop_charge and kia_set_charge_limits no longer accept `vinKey`; pass `vehicle_key` instead. Their result/preview field `vinKey` is now `vehicleKey`. Confirm tokens minted before the upgrade no longer match (the bound subject names `vehicle_key`).

### Features

* **commands:** rename vinKey to vehicle_key on command and charging tools ([#141](https://github.com/chrischall/kiaaccess-mcp/issues/141)) ([cca1c5a](https://github.com/chrischall/kiaaccess-mcp/commit/cca1c5af3469190709fe7dd823347f8364c9281a))
* remove kia_export_refresh_token ([#142](https://github.com/chrischall/kiaaccess-mcp/issues/142)) ([69f460c](https://github.com/chrischall/kiaaccess-mcp/commit/69f460cb3c566c4a250366d46c0997711792f336))


### Bug Fixes

* annotate tools truthfully and sync manifests with the served tools ([#144](https://github.com/chrischall/kiaaccess-mcp/issues/144)) ([e358ecd](https://github.com/chrischall/kiaaccess-mcp/commit/e358ecddfdf8c8941f5b27180c511298282a08ec))
* declare the plugin MCP config under the mcpServers key Claude Code reads ([#145](https://github.com/chrischall/kiaaccess-mcp/issues/145)) ([ac5df48](https://github.com/chrischall/kiaaccess-mcp/commit/ac5df48c361f40e75b747c0865b41db2299222c1))
* **deps:** update @chrischall/mcp-utils to 3.0.0 ([#143](https://github.com/chrischall/kiaaccess-mcp/issues/143)) ([e5057a4](https://github.com/chrischall/kiaaccess-mcp/commit/e5057a4173e7dfac0507425448894e41c521d1c6))
* resolve low-severity audit findings ([#139](https://github.com/chrischall/kiaaccess-mcp/issues/139)) ([d8205ec](https://github.com/chrischall/kiaaccess-mcp/commit/d8205ec2ea4b2966553054c7670982ec24de750f))

## [1.1.5](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.4...v1.1.5) (2026-10-07)


### Bug Fixes

* **deps:** bump dotenv ([#133](https://github.com/chrischall/kiaaccess-mcp/issues/133)) ([4106a76](https://github.com/chrischall/kiaaccess-mcp/commit/4106a76f24d2ae628a6ecd839b4b7752c16f77c0))
* **deps:** bump source-map-js ([#137](https://github.com/chrischall/kiaaccess-mcp/issues/137)) ([83e3552](https://github.com/chrischall/kiaaccess-mcp/commit/83e35527a59f842229d5de34737de6f4d71351e8))
* **deps:** let remote-command confirmations be turned off for clients that never show the prompt ([#135](https://github.com/chrischall/kiaaccess-mcp/issues/135)) ([ddbe407](https://github.com/chrischall/kiaaccess-mcp/commit/ddbe407f8fca692ad970b2c6e8ff4cc8c31663eb))


### Documentation

* document MCP_CONFIRM_ELICITATION ([#138](https://github.com/chrischall/kiaaccess-mcp/issues/138)) ([83fc377](https://github.com/chrischall/kiaaccess-mcp/commit/83fc3771c55ee5da6438a92f36d952c0693d0c2a))

## [1.1.4](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.3...v1.1.4) (2026-10-05)


### Bug Fixes

* **deps:** require @chrischall/mcp-utils 2.14.0 and MCP SDK 2.3.0 ([#129](https://github.com/chrischall/kiaaccess-mcp/issues/129)) ([b4edbb6](https://github.com/chrischall/kiaaccess-mcp/commit/b4edbb6773f8c30fb9e2e4d3aa363f0ffbfd7a16))

## [1.1.3](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.2...v1.1.3) (2026-10-03)


### Bug Fixes

* **deps:** adopt @chrischall/mcp-utils 2.12.0 verifyAfterWrite and host confirm secret ([#125](https://github.com/chrischall/kiaaccess-mcp/issues/125)) ([889cff8](https://github.com/chrischall/kiaaccess-mcp/commit/889cff83c99ac77d66e06e515e2580aa61fecf5a))
* **deps:** bump @chrischall/mcp-utils to 2.10.0 ([#123](https://github.com/chrischall/kiaaccess-mcp/issues/123)) ([3662a9e](https://github.com/chrischall/kiaaccess-mcp/commit/3662a9e297cdc401a8ff64136a994d048e733522))
* **deps:** bump @chrischall/mcp-utils to 2.13.0 ([#128](https://github.com/chrischall/kiaaccess-mcp/issues/128)) ([b773d4d](https://github.com/chrischall/kiaaccess-mcp/commit/b773d4d0091bd2e235804bd308668efb7436e1a1))
* keep write approvals valid across a hosted restart (mcp-utils 2.11.0) ([#124](https://github.com/chrischall/kiaaccess-mcp/issues/124)) ([8194b32](https://github.com/chrischall/kiaaccess-mcp/commit/8194b320722abad00b4c30af00d5cc2c79714937))
* report CDN/WAF blocks as edge_blocked, not a rejected credential (mcp-utils 2.9.0) ([#121](https://github.com/chrischall/kiaaccess-mcp/issues/121)) ([38f7cf2](https://github.com/chrischall/kiaaccess-mcp/commit/38f7cf27726ea50e0917112089ed4d71c69b19aa))
* **session:** keep the saved Kia session consistent across server processes ([#127](https://github.com/chrischall/kiaaccess-mcp/issues/127)) ([4522b97](https://github.com/chrischall/kiaaccess-mcp/commit/4522b972f2d90b655cb083bcaf34b3ad1aef7de5))

## [1.1.2](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.1...v1.1.2) (2026-09-28)


### Bug Fixes

* **deps:** bump the production-dependencies group with 3 updates ([#119](https://github.com/chrischall/kiaaccess-mcp/issues/119)) ([cbb3fb6](https://github.com/chrischall/kiaaccess-mcp/commit/cbb3fb66622587bdc5c271ff7bc978dac87d0d8c))

## [1.1.1](https://github.com/chrischall/kiaaccess-mcp/compare/v1.1.0...v1.1.1) (2026-09-25)


### Bug Fixes

* **deps:** bump dotenv in the production-dependencies group ([#114](https://github.com/chrischall/kiaaccess-mcp/issues/114)) ([4582128](https://github.com/chrischall/kiaaccess-mcp/commit/4582128597b03eb1f2274c53867a8c7ba3314c25))

## [1.1.0](https://github.com/chrischall/kiaaccess-mcp/compare/v1.0.3...v1.1.0) (2026-09-24)


### Features

* confirm writes with a preview token instead of confirm: true ([#110](https://github.com/chrischall/kiaaccess-mcp/issues/110)) ([331373c](https://github.com/chrischall/kiaaccess-mcp/commit/331373c7680198d06eb9c4207f9af1b59ce8c836))

## [1.0.3](https://github.com/chrischall/kiaaccess-mcp/compare/v1.0.2...v1.0.3) (2026-09-23)


### Bug Fixes

* **commands:** return an honest result when a command call is cancelled before or during the send ([#108](https://github.com/chrischall/kiaaccess-mcp/issues/108)) ([53cc615](https://github.com/chrischall/kiaaccess-mcp/commit/53cc615e4ba09d4cd471c1efc64f126177628b30))
* latch Kia credential rejections and make command verification cancellable ([#105](https://github.com/chrischall/kiaaccess-mcp/issues/105)) ([60c0385](https://github.com/chrischall/kiaaccess-mcp/commit/60c03857d44b928ee30e2dfa941b255b67513efd))

## [1.0.2](https://github.com/chrischall/kiaaccess-mcp/compare/v1.0.1...v1.0.2) (2026-09-23)


### Bug Fixes

* **deps:** bump dotenv from 17.4.2 to 18.0.0 ([#101](https://github.com/chrischall/kiaaccess-mcp/issues/101)) ([255326b](https://github.com/chrischall/kiaaccess-mcp/commit/255326b318e998d461ade847222a385eeadafc18))
* **deps:** bump zod in the production-dependencies group ([#100](https://github.com/chrischall/kiaaccess-mcp/issues/100)) ([13014c9](https://github.com/chrischall/kiaaccess-mcp/commit/13014c963db23b06cf58ef20b937d63bf8a08dad))
* **deps:** require zod ^4.6.5 to match @chrischall/mcp-utils 2.4.0 ([#104](https://github.com/chrischall/kiaaccess-mcp/issues/104)) ([ee62c47](https://github.com/chrischall/kiaaccess-mcp/commit/ee62c470f89edac0c7b37a848eec8c9651e564b5))
* **deps:** upgrade @chrischall/mcp-utils to 2.4.0 and @fetchproxy/* to 3.2.0 ([#103](https://github.com/chrischall/kiaaccess-mcp/issues/103)) ([322d087](https://github.com/chrischall/kiaaccess-mcp/commit/322d087d64c775172e515418c07e3e0ce1cca8b8))

## [1.0.1](https://github.com/chrischall/kiaaccess-mcp/compare/v1.0.0...v1.0.1) (2026-09-21)


### Bug Fixes

* **tools:** annotate the credential and MFA tools; leave the car commands alone ([#96](https://github.com/chrischall/kiaaccess-mcp/issues/96)) ([2e256f6](https://github.com/chrischall/kiaaccess-mcp/commit/2e256f6dd42ea854610d4a2cec77dc1470e551b9))

## [1.0.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.9.0...v1.0.0) (2026-09-20)


### Features

* **deps:** take mcp-utils 1.0.0, so the child boots through serveStdio ([#93](https://github.com/chrischall/kiaaccess-mcp/issues/93)) ([f14fd15](https://github.com/chrischall/kiaaccess-mcp/commit/f14fd15e7a70c6549c8be95700e49a23478b98ae))


### Bug Fixes

* **release:** drop bump-minor-pre-major so a breaking change cuts a major ([#95](https://github.com/chrischall/kiaaccess-mcp/issues/95)) ([72d7884](https://github.com/chrischall/kiaaccess-mcp/commit/72d788430cda4fcf370d66560408e45f1a7e1c43))

## [0.9.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.8.2...v0.9.0) (2026-09-17)


### ⚠ BREAKING CHANGES

* **mcp:** migrate server to SDK v2 ([#89](https://github.com/chrischall/kiaaccess-mcp/issues/89))

### Features

* **mcp:** migrate server to SDK v2 ([#89](https://github.com/chrischall/kiaaccess-mcp/issues/89)) ([9e5f469](https://github.com/chrischall/kiaaccess-mcp/commit/9e5f4694183b01f41a8cf7e99d439e58eb9c24b7))


### Bug Fixes

* **mcp:** restore repository source style ([#92](https://github.com/chrischall/kiaaccess-mcp/issues/92)) ([b92dcb0](https://github.com/chrischall/kiaaccess-mcp/commit/b92dcb028f6f3d19e5199ab4738b0183920a6c53))

## [0.8.2](https://github.com/chrischall/kiaaccess-mcp/compare/v0.8.1...v0.8.2) (2026-09-14)


### Bug Fixes

* **deps:** bump the production-dependencies group with 2 updates ([#86](https://github.com/chrischall/kiaaccess-mcp/issues/86)) ([c5b21b0](https://github.com/chrischall/kiaaccess-mcp/commit/c5b21b060ce98c15ffd5095fe42b069210e3428a))

## [0.8.1](https://github.com/chrischall/kiaaccess-mcp/compare/v0.8.0...v0.8.1) (2026-09-10)


### Bug Fixes

* **deps:** @chrischall/mcp-utils 0.26.1 ([#83](https://github.com/chrischall/kiaaccess-mcp/issues/83)) ([1fa760a](https://github.com/chrischall/kiaaccess-mcp/commit/1fa760a4ec83f3ebd5f8831d95c20b1e91f76307))
* **deps:** bump hono from 4.13.0 to 4.13.7 ([#81](https://github.com/chrischall/kiaaccess-mcp/issues/81)) ([b0df55c](https://github.com/chrischall/kiaaccess-mcp/commit/b0df55cebcdeee1b94d53f42b370711ce3fc59f7))
* **deps:** declare the peer floors mcp-utils 0.26.1 requires ([#84](https://github.com/chrischall/kiaaccess-mcp/issues/84)) ([b5cfcce](https://github.com/chrischall/kiaaccess-mcp/commit/b5cfcce2c210c33e3715b38fec1adc0f8d715a13))

## [0.8.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.7.0...v0.8.0) (2026-09-04)


### Features

* **tools:** minify every response ([#70](https://github.com/chrischall/kiaaccess-mcp/issues/70)) ([d827267](https://github.com/chrischall/kiaaccess-mcp/commit/d827267718e26c876a0479bf3eb702990eec1848))

## [0.7.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.6.2...v0.7.0) (2026-08-31)


### Features

* **tools:** add kia_healthcheck ([#57](https://github.com/chrischall/kiaaccess-mcp/issues/57)) ([6c796f8](https://github.com/chrischall/kiaaccess-mcp/commit/6c796f8ca225d7419c0bdc7ab50ec08e62c467bb))

## [0.6.2](https://github.com/chrischall/kiaaccess-mcp/compare/v0.6.1...v0.6.2) (2026-08-26)


### Documentation

* **skill:** declare the name this skill actually publishes under ([#52](https://github.com/chrischall/kiaaccess-mcp/issues/52)) ([8b8ec75](https://github.com/chrischall/kiaaccess-mcp/commit/8b8ec758f8d6392673d7ca1c2898f1f6b72aa90c))

## [0.6.1](https://github.com/chrischall/kiaaccess-mcp/compare/v0.6.0...v0.6.1) (2026-08-11)


### Bug Fixes

* **session:** stop kia_forget_session hiding a valid KIA_RMTOKEN ([#43](https://github.com/chrischall/kiaaccess-mcp/issues/43)) ([639a90e](https://github.com/chrischall/kiaaccess-mcp/commit/639a90ef8f00f94c2846ed336ed6fc95b7e9ee1a)), closes [#41](https://github.com/chrischall/kiaaccess-mcp/issues/41)

## [0.6.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.5.1...v0.6.0) (2026-08-10)


### Features

* **session:** accept a bootstrapped rmtoken via KIA_RMTOKEN ([#40](https://github.com/chrischall/kiaaccess-mcp/issues/40)) ([5b3336a](https://github.com/chrischall/kiaaccess-mcp/commit/5b3336a57b86f4c114112f227c68ee8c29947321))

## [0.5.1](https://github.com/chrischall/kiaaccess-mcp/compare/v0.5.0...v0.5.1) (2026-08-07)


### Refactor

* **connector:** retire the standalone Cloudflare Worker connector ([#34](https://github.com/chrischall/kiaaccess-mcp/issues/34)) ([8bd6ad2](https://github.com/chrischall/kiaaccess-mcp/commit/8bd6ad29a9ded3998b35edfae1c7190e3aebca62))

## [0.5.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.4.1...v0.5.0) (2026-07-28)


### Features

* **vehicles:** report per-seat heat/vent state in kia_vehicle_status ([#28](https://github.com/chrischall/kiaaccess-mcp/issues/28)) ([34c11be](https://github.com/chrischall/kiaaccess-mcp/commit/34c11be3b84338820773a11d373474f65b9ad68f))

## [0.4.1](https://github.com/chrischall/kiaaccess-mcp/compare/v0.4.0...v0.4.1) (2026-07-28)


### Bug Fixes

* **client:** recover a rotated vinkey and accept a quoted temperature ([#23](https://github.com/chrischall/kiaaccess-mcp/issues/23)) ([400feb5](https://github.com/chrischall/kiaaccess-mcp/commit/400feb525c8b03bebf89b5d994752831a2f2bcb0))


### Documentation

* **connector:** correct the code-box behaviour on the login page ([#26](https://github.com/chrischall/kiaaccess-mcp/issues/26)) ([b349c44](https://github.com/chrischall/kiaaccess-mcp/commit/b349c443ea2ab4bf0ef0d3fdec3b54d3bcd712dd)), closes [#18](https://github.com/chrischall/kiaaccess-mcp/issues/18)

## [0.4.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.3.0...v0.4.0) (2026-07-28)


### Features

* **connector:** drop the error banner from the code prompt ([#20](https://github.com/chrischall/kiaaccess-mcp/issues/20)) ([43f15e2](https://github.com/chrischall/kiaaccess-mcp/commit/43f15e2507ee66061d426ba7f71759525211fbb0))
* **connector:** hide the code box until Kia has actually sent a code ([#17](https://github.com/chrischall/kiaaccess-mcp/issues/17)) ([fcb4945](https://github.com/chrischall/kiaaccess-mcp/commit/fcb49455354ba6938fe54116db530ea9c3fd743e))


### Bug Fixes

* **connector:** keep the code box revealed when OTP verification fails ([#21](https://github.com/chrischall/kiaaccess-mcp/issues/21)) ([9d994d0](https://github.com/chrischall/kiaaccess-mcp/commit/9d994d004aea4e67f3c85fdb34bd685b73c12148))

## [0.3.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.2.0...v0.3.0) (2026-07-28)


### Features

* **connector:** complete Kia's MFA in the login page, not by hand ([#10](https://github.com/chrischall/kiaaccess-mcp/issues/10)) ([30d42fc](https://github.com/chrischall/kiaaccess-mcp/commit/30d42fcca0c6542f6b17a3c208df84e0d615f286))
* **connector:** keep the form filled when Kia asks for the code ([#14](https://github.com/chrischall/kiaaccess-mcp/issues/14)) ([38b4018](https://github.com/chrischall/kiaaccess-mcp/commit/38b40181b4bb09bb02dccd5fc50af060f8bef3d7))


### Bug Fixes

* **deps:** override @hono/node-server to the patched 2.0.5+ ([#15](https://github.com/chrischall/kiaaccess-mcp/issues/15)) ([54f27c2](https://github.com/chrischall/kiaaccess-mcp/commit/54f27c21acf68014b42ada925f8c262bf28d9383))


### Documentation

* **charging:** record the documented plugType mapping, flagged as unconfirmed ([#16](https://github.com/chrischall/kiaaccess-mcp/issues/16)) ([4389684](https://github.com/chrischall/kiaaccess-mcp/commit/4389684725f7fb1c80541f9df5760346e2107f7d))
* **connector:** drop the last paste-flow references and pin the otp assertion ([#13](https://github.com/chrischall/kiaaccess-mcp/issues/13)) ([529dafd](https://github.com/chrischall/kiaaccess-mcp/commit/529dafda27492863e4065b8d8a305299a75932fa)), closes [#11](https://github.com/chrischall/kiaaccess-mcp/issues/11) [#6](https://github.com/chrischall/kiaaccess-mcp/issues/6)

## [0.2.0](https://github.com/chrischall/kiaaccess-mcp/compare/v0.1.0...v0.2.0) (2026-07-28)


### Features

* **charging:** verify evc commands against a real vehicle ([#5](https://github.com/chrischall/kiaaccess-mcp/issues/5)) ([0fff3c8](https://github.com/chrischall/kiaaccess-mcp/commit/0fff3c85949cf02ceccfa2ad8a6bda837a70cc38))
* **connector:** raise hosted KIA_WRITE_MODE to "all" ([#7](https://github.com/chrischall/kiaaccess-mcp/issues/7)) ([8956e6d](https://github.com/chrischall/kiaaccess-mcp/commit/8956e6d35e9b6c5a2cef14a4c41cf3e0553f6a79))
* **skills:** add kiaaccess-curl shell-out skill ([#2](https://github.com/chrischall/kiaaccess-mcp/issues/2)) ([8c62dd0](https://github.com/chrischall/kiaaccess-mcp/commit/8c62dd0cce1bdad297d8cb13118e1731c3d0e917))

## 0.1.0 (2026-07-28)


### Features

* Kia Access MCP server with vehicle status, doors, climate and charging ([11bc890](https://github.com/chrischall/kiaaccess-mcp/commit/11bc8902c4f63d2f5f13d680f6c3757db21e12b6))
