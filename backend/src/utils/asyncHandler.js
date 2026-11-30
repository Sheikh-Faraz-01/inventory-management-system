// What this code does:
// It catches errors from asynchronous controller functions and forwards them to Express's error-handling middleware.
// This saves us from writing repetitive try/catch blocks in every controller.

const asyncHandler = (requestHandler) => {
  return (req, res, next) => {
    Promise.resolve(requestHandler(req, res, next))
      .catch(next);
  };
};

export default asyncHandler;