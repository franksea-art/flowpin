/** An error that can be shown to the agent or the person as is. */
export class UserError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
    this.name = 'UserError'
  }
}
