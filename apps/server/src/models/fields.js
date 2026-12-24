export const nonnegativeInt = (defaultValue) => ({
  type: Number, required: true, min: 0, validate: Number.isSafeInteger,
  ...(defaultValue === undefined ? {} : { default: defaultValue })
});
export const positiveInt = () => ({ ...nonnegativeInt(), min: 1 });
export const matchIdField = () => ({ type: String, required: true, trim: true, maxlength: 100 });
