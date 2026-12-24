import { ApiError } from "../utils/ApiError.js";

export function validate(schema) {
  return (req, res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(new ApiError(400, "Invalid input: " +
        result.error.issues.map(issue => issue.path.join(".") || "body").join(", "), "INVALID_INPUT"));
    }
    req.body = result.data;
    next();
  };
}
