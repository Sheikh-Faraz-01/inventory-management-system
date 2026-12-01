// A reusable error-handling utility. Its purpose is to handle errors from asynchronous Express route handlers without writing try/catch in every controller.

const asyncHandler = (requestHandler) => {
  return (req, res, next) => {
    Promise.resolve(requestHandler(req, res, next))
      .catch(next);
  };
};

export default asyncHandler;