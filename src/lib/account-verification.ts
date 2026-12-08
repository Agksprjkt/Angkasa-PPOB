export function hasVerifiedAccountContact(input: {
  emailVerified?: boolean;
  phoneNumberVerified?: boolean;
}) {
  return input.emailVerified === true || input.phoneNumberVerified === true;
}
