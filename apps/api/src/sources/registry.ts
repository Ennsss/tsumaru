import type { Db } from "../db/client.js";
import { SourceCacheStore } from "./cache.js";
import { MangaDexSource } from "./mangadex/index.js";
import { WeebCentralSource } from "./weebcentral/index.js";
import { SourceError, type Source } from "./types.js";

export class SourceRegistry {
  readonly sources: Source[];
  readonly cache: SourceCacheStore;
  constructor(db: Db | null, factory?: (cache: SourceCacheStore) => Source[]) {
    this.cache = new SourceCacheStore(db);
    this.sources = factory ? factory(this.cache) : [new WeebCentralSource(this.cache), new MangaDexSource(this.cache)];
  }
  get primary() { return this.sources[0]; }
  get(id: string): Source {
    const s = this.sources.find((x) => x.id === id);
    if (!s) throw new SourceError(`unknown source '${id}'`, 404);
    return s;
  }
  list() { return this.sources.map((s) => ({ id: s.id, name: s.name, baseUrl: s.baseUrl, genres: s.genres() })); }
}
