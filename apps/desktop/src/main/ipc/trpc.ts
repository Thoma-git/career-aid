// The only way to build an IPC procedure (decision 0019). Each takes a Zod input and output schema;
// leaving either out is a compile error. Inputs are checked when the router is built: every object
// at any depth must be a strict object, and records, any and unknown are refused, so the renderer
// can send nothing a schema doesn't name. Outputs are parsed on the way out (a subscription's
// items one by one), so a resolver can't leak fields its schema doesn't list.
import { initTRPC, TRPCError } from '@trpc/server';
import { z } from 'zod';

/**
 * Why an input schema would let unchecked data through, with the path to the part at fault;
 * undefined when it is fine.
 */
export function inputSchemaProblem(schema: z.ZodType): string | undefined {
  return walk(schema, '(input)', new Set());
}

type DefKey =
  'element' | 'items' | 'rest' | 'options' | 'left' | 'right' | 'in' | 'out' | 'innerType';

const REFUSED = new Set([
  'record',
  'map',
  'set',
  'any',
  'unknown',
  'custom',
  'lazy',
  'promise',
  'function',
]);

function walk(schema: z.ZodType, path: string, seen: Set<z.ZodType>): string | undefined {
  if (seen.has(schema)) return undefined;
  seen.add(schema);
  const def = schema.def as z.core.$ZodTypeDef & Partial<Record<DefKey, unknown>>;
  const child = (inner: unknown, at: string) => walk(inner as z.ZodType, at, seen);

  if (REFUSED.has(def.type)) return `${path}: ${def.type} schemas are not allowed in IPC inputs`;
  switch (def.type) {
    case 'object': {
      const { shape, catchall } = (schema as z.ZodObject).def;
      if (!(catchall instanceof z.ZodNever)) {
        return `${path}: IPC object inputs must be z.strictObject, so unknown keys are refused`;
      }
      for (const [key, value] of Object.entries(shape)) {
        const problem = child(value, path === '(input)' ? key : `${path}.${key}`);
        if (problem) return problem;
      }
      return undefined;
    }
    case 'array':
      return child(def.element, `${path}[]`);
    case 'tuple':
      return firstProblem([...(def.items as unknown[]), def.rest], (item, i) =>
        child(item, `${path}[${String(i)}]`),
      );
    case 'union':
      return firstProblem(def.options as unknown[], (option) => child(option, path));
    case 'intersection':
      return firstProblem([def.left, def.right], (side) => child(side, path));
    // Both sides: z.preprocess puts a pass-anything transform in `in` and the real schema in `out`.
    case 'pipe':
      return firstProblem([def.in, def.out], (side) => child(side, path));
    case 'optional':
    case 'nullable':
    case 'default':
    case 'prefault':
    case 'nonoptional':
    case 'readonly':
    case 'catch':
      return child(def.innerType, path);
    default:
      return undefined;
  }
}

function firstProblem(
  items: unknown[],
  check: (item: unknown, index: number) => string | undefined,
): string | undefined {
  for (const [index, item] of items.entries()) {
    if (item === undefined || item === null) continue;
    const problem = check(item, index);
    if (problem) return problem;
  }
  return undefined;
}

function checkedInput<T extends z.ZodType>(input: T): T {
  const problem = inputSchemaProblem(input);
  if (problem) throw new TypeError(problem);
  return input;
}

interface Schemas<I extends z.ZodType, O extends z.ZodType> {
  input: I;
  output: O;
}

interface ResolverOptions<I extends z.ZodType> {
  input: z.output<I>;
  signal: AbortSignal | undefined;
}

/** tRPC types an unset input as undefined; `z.void()` makes that the parsed value anyway. */
function resolverOptions<I extends z.ZodType>(opts: {
  input: unknown;
  signal: AbortSignal | undefined;
}): ResolverOptions<I> {
  return { input: opts.input as z.output<I>, signal: opts.signal };
}

export function createTrpc(isDev: boolean) {
  const t = initTRPC.create({ isDev });
  const base = <I extends z.ZodType>(input: I) => t.procedure.input(checkedInput(input));

  return {
    router: t.router,

    query: <I extends z.ZodType, O extends z.ZodType>(
      { input, output }: Schemas<I, O>,
      resolve: (opts: ResolverOptions<I>) => z.input<O> | Promise<z.input<O>>,
    ) =>
      base(input)
        .output(output)
        .query(
          // Typed by `resolve` above; tRPC's own output type doesn't resolve through the generic.
          (opts) => resolve(resolverOptions<I>(opts)) as never,
        ),

    mutation: <I extends z.ZodType, O extends z.ZodType>(
      { input, output }: Schemas<I, O>,
      resolve: (opts: ResolverOptions<I>) => z.input<O> | Promise<z.input<O>>,
    ) =>
      base(input)
        .output(output)
        .mutation(
          // Typed by `resolve` above; tRPC's own output type doesn't resolve through the generic.
          (opts) => resolve(resolverOptions<I>(opts)) as never,
        ),

    /** `output` is the schema of one yielded item. */
    subscription: <I extends z.ZodType, O extends z.ZodType>(
      { input, output }: Schemas<I, O>,
      generate: (opts: ResolverOptions<I>) => AsyncIterable<z.input<O>>,
    ) =>
      base(input).subscription(async function* (opts): AsyncGenerator<z.output<O>> {
        for await (const item of generate(resolverOptions<I>(opts))) {
          const parsed = output.safeParse(item);
          if (!parsed.success) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Output validation failed',
              cause: parsed.error,
            });
          }
          yield parsed.data;
        }
      }),
  };
}
