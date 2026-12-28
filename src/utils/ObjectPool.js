/**
 * Generic object pool. Everything that appears and disappears during a run
 * (segments, tiles, scenery, obstacles, power-ups) goes through one of these.
 */
export class ObjectPool {
  /**
   * @param {() => any} create  builds a new object when the pool is empty
   * @param {{onAcquire?:(o)=>void,onRelease?:(o)=>void,onDispose?:(o)=>void}} hooks
   */
  constructor(create, { onAcquire, onRelease, onDispose } = {}) {
    this.create = create;
    this.onAcquire = onAcquire;
    this.onRelease = onRelease;
    this.onDispose = onDispose;
    this.free = [];
    this.live = new Set();
    this.created = 0;
  }

  prewarm(count) {
    while (this.created < count) {
      const obj = this.#make();
      this.onRelease?.(obj);
      this.free.push(obj);
    }
    return this;
  }

  #make() { this.created++; return this.create(); }

  acquire() {
    const obj = this.free.pop() ?? this.#make();
    this.live.add(obj);
    this.onAcquire?.(obj);
    return obj;
  }

  release(obj) {
    if (!this.live.delete(obj)) return;
    this.onRelease?.(obj);
    this.free.push(obj);
  }

  releaseAll() { for (const obj of [...this.live]) this.release(obj); }

  dispose() {
    this.releaseAll();
    if (this.onDispose) this.free.forEach(this.onDispose);
    this.free.length = 0;
    this.created = 0;
  }
}
