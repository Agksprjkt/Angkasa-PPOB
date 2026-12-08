export function hasVerifiedAccountContact(input: {
  emailVerified: boolean;
  phoneNumberVerified: boolean;
}) {
  return input.emailVerified || input.phoneNumberVerified;
}
