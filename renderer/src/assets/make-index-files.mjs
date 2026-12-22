// @ts-check

import fnv1a from "@sindresorhus/fnv1a";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function makeIndexFiles() {
  const LANGUAGES = [
    "en",
    "ru",
    "cmn-Hant",
    "ko",
    "ja",
    "de",
    "es",
    "pt",
    "fr",
    "th",
  ];

  for (const lang of LANGUAGES) {
    const lineStarts = {
      /** @type{Array<{ hash: number, start: number }>} */
      statsByRef: [],
      /** @type{Array<{ hash: number, start: number }>} */
      matchers: [],
    };

    {
      const ndjson = fs.readFileSync(
        path.join(__dirname, `../../public/data/${lang}/stats.ndjson`),
        { encoding: "utf-8" },
      );
      let start = 0;
      while (start !== ndjson.length) {
        const end = ndjson.indexOf("\n", start);
        /** @type {import('./data/interfaces').StatOrGroup} */
        const statOrGroup = JSON.parse(ndjson.slice(start, end));
        const stats =
          "stats" in statOrGroup ? statOrGroup.stats : [statOrGroup];
        for (const stat of stats) {
          lineStarts.statsByRef.push({
            start,
            hash: Number(fnv1a(stat.ref, { size: 32 })),
          });
          for (const matcher of stat.matchers) {
            if (matcher.advanced) {
              lineStarts.matchers.push({
                start,
                hash: Number(fnv1a(matcher.advanced, { size: 32 })),
              });
            } else {
              lineStarts.matchers.push({
                start,
                hash: Number(fnv1a(matcher.string, { size: 32 })),
              });
            }
          }
        }
        start = end + 1;
      }
    }

    {
      const indexData = new Uint32Array(lineStarts.statsByRef.length * 2);
      lineStarts.statsByRef.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < lineStarts.statsByRef.length; i += 1) {
        indexData[i * 2 + 0] = lineStarts.statsByRef[i].hash;
        indexData[i * 2 + 1] = lineStarts.statsByRef[i].start;
      }
      fs.writeFileSync(
        path.join(__dirname, "../../public/data", lang, "stats-ref.index.bin"),
        indexData,
      );
    }

    {
      const indexData = new Uint32Array(lineStarts.matchers.length * 2);
      lineStarts.matchers.sort((a, b) => a.hash - b.hash);
      for (let i = 0; i < lineStarts.matchers.length; i += 1) {
        indexData[i * 2 + 0] = lineStarts.matchers[i].hash;
        indexData[i * 2 + 1] = lineStarts.matchers[i].start;
      }
      fs.writeFileSync(
        path.join(
          __dirname,
          "../../public/data",
          lang,
          "stats-matcher.index.bin",
        ),
        indexData,
      );
    }
  }

  for (const lang of LANGUAGES) {
    const ndjson = fs.readFileSync(
      path.join(__dirname, `../../public/data/${lang}/items.ndjson`),
      { encoding: "utf-8" },
    );
    // Different localized names may share one English reference, and vice versa.
    // Index each column independently, starting at its first variant.
    const indexes = { name: new Map(), refName: new Map() };
    let start = 0;
    while (start < ndjson.length) {
      const end = ndjson.indexOf("\n", start);
      const item = JSON.parse(
        ndjson.slice(start, end === -1 ? undefined : end),
      );
      for (const [field, entries] of Object.entries(indexes)) {
        if (!item[field]) continue;
        const key = `${item.namespace}::${item[field]}`;
        if (!entries.has(key)) entries.set(key, start);
      }
      if (end === -1) break;
      start = end + 1;
    }

    for (const [field, entries] of Object.entries(indexes)) {
      const lines = Array.from(entries, ([key, offset]) => ({
        hash: Number(fnv1a(key, { size: 32 })),
        offset,
      })).sort((a, b) => a.hash - b.hash);
      const data = new Uint32Array(lines.length * 2);
      lines.forEach(({ hash, offset }, i) => {
        data[i * 2] = hash;
        data[i * 2 + 1] = offset;
      });
      const column = field === "name" ? "name" : "ref";
      fs.writeFileSync(
        path.join(
          __dirname,
          "../../public/data",
          lang,
          `items-${column}.index.bin`,
        ),
        data,
      );
    }
  }
}

if (fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  makeIndexFiles();
}
