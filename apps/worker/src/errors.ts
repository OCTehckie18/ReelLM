/**
 * A failure the user must act on (bad file, over limits). Not retried.
 * `userMessage` is shown in the UI verbatim, so keep it plain and actionable (DESIGN §3.5).
 */
export class UserFacingError extends Error {
  constructor(
    public readonly code: string,
    public readonly userMessage: string,
  ) {
    super(code);
    this.name = "UserFacingError";
  }
}

export const GENERIC_FAILURE = "Something went wrong while reading this source. Try uploading it again.";
