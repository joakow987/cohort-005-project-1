// Implementation. Private to the package: nothing outside may import this.
export function greet(name: string): string {
  return `Hello, ${name.trim() || "stranger"}.`;
}
