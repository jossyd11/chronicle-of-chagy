declare module 'potrace' {
  const potrace: { trace(file: string | Buffer, opts: Record<string, unknown>, cb: (err: Error | null, svg: string) => void): void };
  export default potrace;
}
