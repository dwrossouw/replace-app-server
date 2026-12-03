const multer = require("multer");
const HttpError = require("../utils/httpError.utils");
const storage = multer.memoryStorage();

const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, cb) => {
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new HttpError(
          415,
          "Unsupported image format. Please upload a JPEG, PNG or WebP image.",
        ),
      );
    }
  },
});

module.exports = upload;
