import multer from "multer";  // Express middleware for handling multipart/form-data and file uploads.

const upload = multer({

  storage: multer.memoryStorage(), // Stores the uploaded file temporarily in the server's RAM.

  limits: {
    fileSize: 5 * 1024 * 1024, // Max File Limit to 5 MB
  },

  // cb is the Callback used to accept or reject the file.
  fileFilter: (req, file, cb) => {

    // Checks the MIME type provided for the uploaded file.
    const isCSV =
      file.mimetype === "text/csv" ||
      file.originalname.toLowerCase().endsWith(".csv");

    // If the file doesn't satisfy either condition above, we reject it.
    if (!isCSV) {
      const error = new Error("Only CSV files are allowed");
      error.statusCode = 400;

      return cb(error); // This passes the error to Multer's callback.
    }

    // This executes when the file passes our filter.The callback accepts two arguments:
    // First argument: Error, or null if there is no error.
    // Second argument: Whether to accept the file.
    cb(null, true);

  },
});

export default upload;
