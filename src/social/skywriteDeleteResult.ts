/** HTTP 200 is not enough. The body must say the owned row was deleted. */
export function skywriteDeleteSucceeded(
  responseOk: boolean,
  bodyOk: boolean | undefined,
): boolean {
  return responseOk && bodyOk === true;
}
