import { api } from "./http.js";

export class ItemService {
  constructor(resource, cache = new Map()) {
    this.resource = resource;
    this.cache = cache;
  }

  async getAll(params = {}, useCache = true) {
    const key = `${this.resource}?${new URLSearchParams(params).toString()}`;
    if (useCache && this.cache.has(key)) {
      return this.cache.get(key);
    }
    const { data } = await api.get(this.resource, { params });
    this.cache.set(key, data);
    return data;
  }

  async getById(id) {
    const key = `${this.resource}/${id}`;
    if (this.cache.has(key)) {
      return this.cache.get(key);
    }
    const collection = this.cache.get(`${this.resource}?`);
    if (Array.isArray(collection)) {
      const cachedItem = collection.find((item) => Number(item.id) === Number(id));
      if (cachedItem) {
        this.cache.set(key, cachedItem);
        return cachedItem;
      }
    }
    const { data } = await api.get(this.resource, { params: { id } });
    if (!Array.isArray(data)) {
      throw new Error(`The ${this.resource} API returned an invalid item response.`);
    }
    const item = data.find((entry) => Number(entry.id) === Number(id)) || null;
    if (item) {this.cache.set(key, item);}
    return item;
  }

  async create(payload) {
    const { data } = await api.post(this.resource, payload);
    this.invalidate();
    return data;
  }

  async update(id, payload) {
    const { data } = await api.patch(`${this.resource}/${id}`, payload);
    this.invalidate();
    return data;
  }

  async delete(id) {
    await api.delete(`${this.resource}/${id}`);
    this.invalidate();
  }

  invalidate() {
    for (const key of this.cache.keys()) {
      if (key.startsWith(this.resource)) {
        this.cache.delete(key);
      }
    }
  }
}
