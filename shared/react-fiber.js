// The React fiber behind a DOM node, or null. Walk fiber.return and read memoizedProps.
export function fiberOf(node) {
  if (!node || typeof node !== "object") return null;
  try {
    for (var k in node) if (k.indexOf("__reactFiber$") === 0 || k.indexOf("__reactInternalInstance$") === 0) return node[k];
  } catch (e) {}
  return null;
}
