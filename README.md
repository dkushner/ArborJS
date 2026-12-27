# ArborJS

An extensible L-system parser and evaluator for TypeScript, with a three.js playground.

> **Version 2 is being rewritten from scratch in TypeScript and has no features yet.** The
> [1.x releases](https://www.npmjs.com/package/arborjs) on npm are the old version, and their grammars are not compatible with version 2.

## Layout

| Path          | Contents                                                               |
| ------------- | ---------------------------------------------------------------------- |
| `src/`        | `arborjs`: parser, derivation and turtle, with no dependencies         |
| `src/three/`  | `arborjs/three`: brushes that turn turtle output into three.js objects |
| `playground/` | The playground site; not published to npm                              |
| `test/`       | Tests                                                                  |

## Development

Requires the Node version in `.nvmrc`.

```sh
npm install
npm run dev      # start the playground
npm test         # run the tests
npm run check    # run everything CI runs
npm run format   # fix formatting and safe lint problems
```

## License

[MIT](LICENSE)
