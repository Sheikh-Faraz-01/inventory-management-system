// memoryStorage() keeps the uploaded file in memory.
// limits.fileSize restricts uploads to 5 MB.
// fileFilter checks whether the uploaded file is a CSV.
// cb() tells Multer whether to accept or reject the file.

import multer from "multer";

const upload = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },

  fileFilter: (req, file, cb) => {
    const isCSV =
      file.mimetype === "text/csv" ||
      file.originalname.toLowerCase().endsWith(".csv");

    if (!isCSV) {
      const error = new Error("Only CSV files are allowed");
      error.statusCode = 400;
      return cb(error);
    }

    cb(null, true);
  },
});

export default upload;
