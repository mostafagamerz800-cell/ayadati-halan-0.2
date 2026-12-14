/** One-shot intent: the visitor pressed a "new patient" door and expects the signup form. */
let signupIntent = false;
export const requestSignup = () => {
  signupIntent = true;
};
export const takeSignupIntent = () => {
  const value = signupIntent;
  signupIntent = false;
  return value;
};
