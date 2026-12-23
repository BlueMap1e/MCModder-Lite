export type Equal<X, Y> =
  (<T>() => T extends X ? 1 : 2) extends <T>() => T extends Y ? 1 : 2 ? true : false;

export type KeysOfType<T, P> = {
  [K in keyof T]-?: T[K] extends P ? K : never;
}[keyof T];

export type KeysOfExactType<T, P> = {
  [K in keyof T]-?: Equal<T[K], P> extends true ? K : never;
}[keyof T];

export type ValueOf<T extends Record<PropertyKey, unknown>> = T[keyof T];

export type DeepPartial<T> = {
  [P in keyof T]?: T[P] extends object ? DeepPartial<T[P]> : T[P];
};

export type ReverseMap<T extends Record<PropertyKey, PropertyKey>> = {
  [K in keyof T as T[K]]: K;
};

export type ElementOf<T extends readonly unknown[]> = T[number];

export type ArrayToMap<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
> = {
  [V in Extract<ElementOf<T>[K], PropertyKey>]: Extract<ElementOf<T>, { [P in K]: V }>;
};

export type ArrayToMap2<
  T extends ReadonlyArray<Record<PropertyKey, unknown>>,
  K extends keyof ElementOf<T>,
  K2 extends keyof ElementOf<T>,
> = {
  [V in Extract<ElementOf<T>[K], PropertyKey>]: Extract<ElementOf<T>, { [P in K]: V }>[K2];
};

export type WithDefault<T, V> =
  Equal<Extract<T, undefined>, undefined> extends true ? Exclude<T, undefined> | V : T;

export type WithDefaultKey<T extends Record<PropertyKey, unknown>, K extends PropertyKey, V> = Omit<
  T,
  K
> & {
  [P in K]: P extends keyof T ? WithDefault<T[P], V> : V;
};

export type Awaitable<T> = T | Promise<T>;

export type IndexedType<T extends object, K extends number | string | symbol = number> = T & {
  _primaryKey: K;
};

export type IDBInsertType<T extends object> = T & { _filename: string };

export type MapKeyHandler<V, K> = (data: V) => K | K[];
