![logo](./docs/RePlace-logo.png)
# RePlace – Backend

### We Have More When We Share.
![Node.js](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-000000?style=for-the-badge&logo=express&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=for-the-badge&logo=mongodb&logoColor=white)
![Mongoose](https://img.shields.io/badge/Mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-000000?style=for-the-badge&logo=jsonwebtokens&logoColor=white)
![Cloudinary](https://img.shields.io/badge/Cloudinary-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white)
![Multer](https://img.shields.io/badge/Multer-D67D5D?style=for-the-badge)
![Vercel](https://img.shields.io/badge/Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-78977A?style=for-the-badge)

RePlace is a community-driven gifting platform that connects people
through the sharing of pre-loved items within their local neighbourhoods.

Inspired by the African philosophy of Ubuntu, RePlace encourages
generosity, sustainability and meaningful community connections.

This repository contains the backend REST API for RePlace, developed
as the final full-stack project for the Ironhack Web Development
Bootcamp.

## Description

The RePlace backend is responsible for managing user authentication,
database operations, treasure listings, location-based discovery,
collection requests, notifications and the treasure-sharing lifecycle.

The server provides a RESTful API built with Node.js, Express.js
and MongoDB, which communicates with a separate React frontend.

## Features

### Authentication and Authorisation

- User registration and login.
- Password hashing using bcryptjs.
- JWT-based authentication.
- Token verification middleware.
- Protected API endpoints.
- Resource ownership and permission checks.
- User input validation.

### User Management

- Personal user profiles.
- Community member profiles.
- User location management.
- Retrieval of personal listings.
- Retrieval of personal treasure requests.
- Separation of private and publicly accessible user information.

### Treasure Management

- Create, read, update and cancel treasure listings.
- Image uploads and cloud-based image storage.
- Category and quantity management.
- Collection location and instructions.
- Separate request and collection deadlines.
- Listing status management.
- Reopening eligible listings.
- Completion of successful gifting activities.


### Geospatial Discovery

- GeoJSON Point location storage.
- MongoDB 2dsphere geospatial indexing.
- Authenticated location-based treasure discovery.
- Discovery based on the authenticated user's saved location.
- Server-side retrieval of user coordinates rather than accepting
  arbitrary search coordinates from the client.
- Default discovery radius of 2 km.
- Supported discovery radii of 1, 2, 3 and 5 km.
- Maximum discovery radius of 5 km.
- Category-based filtering.
- Separate user and treasure collection locations.
- Server-side distance calculations using the Haversine formula.
- Enforcement of the 5 km sharing radius during claim creation
  and reactivation.
- Protection of exact collection coordinates.


### Claim Management

- Submit requests for available treasures.
- Withdraw and reactivate requests.
- Select a recipient from interested community members.
- Confirm or decline a selection.
- Cancel confirmed collection arrangements.
- Manage request and confirmation deadlines.
- Prevent duplicate claims through a compound unique index.
- Manage listing and claim status transitions.

### Notifications

- Generate notifications for treasure-sharing events.
- Retrieve personal notifications.
- Track read and unread notifications.
- Mark individual notifications as read.
- Mark all notifications as read.

### Data Integrity and Privacy

- Mongoose schema validation.
- MongoDB transactions for related database operations.
- Conditional updates to protect against conflicting actions.
- Restricted access to collection details.
- Exclusion of sensitive fields from default database queries.
- Centralised error handling.

## Technologies Used

| Technology | Purpose |
| --- | --- |
| Node.js | JavaScript server runtime |
| Express.js | REST API framework |
| MongoDB | NoSQL database |
| Mongoose | Database modelling and validation |
| JSON Web Token | Authentication |
| bcryptjs | Password hashing |
| Cloudinary | Cloud-based image storage |
| Multer | Multipart form and image upload handling |
| CORS | Cross-origin request configuration |
| Morgan | HTTP request logging |
| GeoJSON | Geographic location representation |
| Postman | Manual API testing |
| Git and GitHub | Version control |

## Application Architecture

RePlace follows the MERN stack architecture:

- MongoDB – Database
- Express.js – Backend framework
- React – Frontend application
- Node.js – Server runtime

The backend follows a modular architecture that separates routing,
business logic, database models, middleware and configuration.

    React Frontend
          |
          | HTTP / JSON / FormData
          v
    Express REST API
          |
          v
    Routes and Middleware
          |
          v
    Controllers
          |
          v
    Mongoose Models
          |
          v
    MongoDB Database

Cloudinary is used as an external service for storing treasure images.

## Project Structure

    replace-app-server/
    ├── config/          # Express and Cloudinary configuration
    ├── controllers/     # Application and business logic
    ├── db/              # MongoDB connection
    ├── errors/          # Centralised error handling
    ├── middlewares/     # Authentication and upload middleware
    ├── models/          # Mongoose models and schemas
    ├── routes/          # REST API route definitions
    ├── server.js        # Server entry point
    ├── package.json     # Dependencies and scripts
    ├── .gitignore       # Git exclusion rules
    └── README.md        # Project documentation

## Database Models

### User

Stores account information, authentication credentials and
the user's saved location.

| Field | Type |
| --- | --- |
| fullName | String |
| displayName | String |
| email | String |
| passwordHash | String |
| neighbourhood | String |
| location | GeoJSON Point |
| role | String |
| createdAt | Date |
| updatedAt | Date |

Sensitive information such as full names, email addresses,
password hashes and exact locations is excluded from default queries.

### Listing

Represents a treasure shared by a community member.

| Field | Type |
| --- | --- |
| giver | ObjectId (User) |
| title | String |
| description | String |
| category | String |
| quantity | Number |
| imageUrl | String |
| imagePublicId | String |
| neighbourhood | String |
| collectionLocation | GeoJSON Point |
| collectionInstructions | String |
| requestDeadline | Date |
| collectionDeadline | Date |
| status | String |
| requestsOpen | Boolean |
| selectedClaim | ObjectId (Claim) |
| createdAt | Date |
| updatedAt | Date |

#### Listing Statuses

- available
- reserved
- completed
- cancelled
- expired

### Claim

Represents a community member's request to receive a treasure.

| Field | Type |
| --- | --- |
| listing | ObjectId (Listing) |
| requester | ObjectId (User) |
| message | String |
| status | String |
| confirmationDeadline | Date |
| createdAt | Date |
| updatedAt | Date |

#### Claim Statuses

- pending
- withdrawn
- selected
- confirmed
- declined
- expired
- cancelled
- not_selected
- completed

A compound unique index on the listing and requester fields prevents
a user from creating duplicate claims for the same treasure.

### Notification

Stores notifications generated by treasure-sharing activities.

| Field | Type |
| --- | --- |
| recipient | ObjectId (User) |
| listing | ObjectId (Listing) |
| type | String |
| message | String |
| isRead | Boolean |
| createdAt | Date |
| updatedAt | Date |

### Location Schema

A reusable GeoJSON schema is used to represent geographical locations.

```json
{
  "type": "Point",
  "coordinates": [-9.1393, 38.7223]
}
```

Coordinates are stored in the following order:

    [longitude, latitude]

The Listing model uses a 2dsphere index to support geographical
distance queries.

## Database Relationships

- A User can create multiple Listings.
- A User can submit multiple Claims.
- A Listing can receive multiple Claims.
- A Listing can reference one selected Claim at a time.
- A Claim belongs to one Listing and one requesting User.
- A User can receive multiple Notifications.
- Each Notification references a Listing.

![logo](./docs/RePlace-database-schema.svg)

## API Endpoints

All application API endpoints are prefixed with `/api`.

### Health Check

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| GET | `/` | No | Check server availability |

### Authentication

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| POST | `/api/auth/signup` | No | Register a new user |
| POST | `/api/auth/login` | No | Authenticate a user |
| GET | `/api/auth/verify` | Yes | Verify authentication token |

### Users

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| GET | `/api/users/me` | Yes | Retrieve personal profile |
| PATCH | `/api/users/me/location` | Yes | Update user location |
| GET | `/api/users/me/listings` | Yes | Retrieve personal listings |
| GET | `/api/users/me/claims` | Yes | Retrieve personal claims |
| GET | `/api/users/:id` | No | Retrieve public user profile |


### Listings

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| POST | `/api/listings` | Yes | Create a listing |
| GET | `/api/listings` | Yes | Discover available listings using the authenticated user's saved location |
| GET | `/api/listings/:id` | Yes | Retrieve listing details |
| PATCH | `/api/listings/:id` | Yes | Update a listing |
| DELETE | `/api/listings/:id` | Yes | Cancel a listing |
| POST | `/api/listings/:id/claims` | Yes | Submit a claim |
| GET | `/api/listings/:id/claims` | Yes | Retrieve listing claims |
| PATCH | `/api/listings/:id/reopen` | Yes | Reopen a listing |
| GET | `/api/listings/:id/collection` | Yes | Retrieve authorised collection details |
| PATCH | `/api/listings/:id/complete` | Yes | Complete the gifting process |


### Claims

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| PATCH | `/api/claims/:id/withdraw` | Yes | Withdraw a claim |
| PATCH | `/api/claims/:id/reactivate` | Yes | Reactivate a claim |
| PATCH | `/api/claims/:id/select` | Yes | Select a recipient |
| PATCH | `/api/claims/:id/confirm` | Yes | Confirm collection |
| PATCH | `/api/claims/:id/decline` | Yes | Decline selection |
| PATCH | `/api/claims/:id/cancel` | Yes | Cancel a confirmed claim |

### Notifications

| Method | Endpoint | Authentication | Description |
| --- | --- | --- | --- |
| GET | `/api/notifications` | Yes | Retrieve notifications |
| PATCH | `/api/notifications/read-all` | Yes | Mark all notifications as read |
| PATCH | `/api/notifications/:id/read` | Yes | Mark a notification as read |


## Authentication and Authorisation

Protected API endpoints require a valid JSON Web Token (JWT).

The token must be included in the HTTP request headers using
the Bearer authentication scheme:

```http
Authorization: Bearer <token>
```

Authentication middleware verifies the token before allowing
the request to proceed to the relevant controller.

### Public Endpoints

Only the following endpoints are accessible without authentication:

- `GET /` – Server health check.
- `POST /api/auth/signup` – User registration.
- `POST /api/auth/login` – User authentication.
- `GET /api/users/:id` – Public community member profile.

All other endpoints require a valid authentication token.

### Resource-Based Authorisation

Authentication alone does not grant unrestricted access to resources.

Controllers perform additional ownership, permission and
business-rule checks to ensure that users can only perform
actions they are authorised to carry out.

Exact collection coordinates and collection instructions are
accessible only to the giver or the eligible confirmed recipient.

Invalid or expired authentication tokens result in a
401 Unauthorized response.


## Treasure-Sharing Workflow

1. A giver creates a treasure listing.
2. Nearby community members discover the treasure.
3. Interested users submit claims.
4. The giver selects a recipient.
5. The selected recipient confirms or declines the selection.
6. Following confirmation, the listing becomes reserved.
7. The confirmed recipient gains access to collection details.
8. The treasure is collected.
9. The gifting process is marked as completed.

Additional workflows handle withdrawn requests, declined selections,
expired deadlines, cancellations and reopened listings.


## Image Uploads

Treasure images are submitted using multipart/form-data.

Multer handles incoming image uploads, while Cloudinary provides
cloud-based image storage.

Image uploads are subject to the following restrictions:

- Maximum file size of 5 MB.
- One image per listing upload.
- Supported MIME types: JPEG, PNG and WebP.

The Listing model stores the image URL and the corresponding
Cloudinary public ID.

When an image is replaced successfully, the previous image
is removed from Cloudinary.

Compensating cleanup operations are used to remove newly uploaded
images when a database operation fails with a definitive error,
reducing the risk of orphaned cloud resources.


## Installation and Local Development

### Prerequisites

- A recent version of Node.js supporting process.loadEnvFile()
- npm
- Git
- MongoDB Atlas or a transaction-capable MongoDB deployment
- A Cloudinary account

### 1. Clone the repository

```bash
git clone https://github.com/dwrossouw/replace-app-server.git
```

### 2. Navigate to the project directory

```bash
cd replace-app-server
```

### 3. Install dependencies

```bash
npm install
```

### 4. Configure environment variables

Create a `.env` file in the root directory of the project.

```env
PORT=5005
ORIGIN=http://localhost:5173

MONGODB_URI=your_mongodb_connection_string

TOKEN_SECRET=your_secure_jwt_secret

CLOUDINARY_NAME=your_cloudinary_cloud_name
CLOUDINARY_KEY=your_cloudinary_api_key
CLOUDINARY_SECRET=your_cloudinary_api_secret
```

Replace the placeholder values with your own configuration.

Never commit the `.env` file or sensitive credentials to GitHub.

MongoDB transactions require a replica set or a supported sharded
cluster. MongoDB Atlas can provide a transaction-capable deployment.

### 5. Start the development server

```bash
npm run dev
```

The server will be available at:

    http://localhost:5005

### 6. Verify the server

Send a GET request to:

    http://localhost:5005/

Expected response:

```json
"All good in the hood."
```

## Available Scripts

| Command | Description |
| --- | --- |
| npm run dev | Start the server in watch mode |
| npm start | Start the server normally |

## API Testing

Postman can be used to test the REST API independently of
the frontend application.

Recommended testing scenarios include:

- User registration and login.
- Token verification.
- Unauthenticated requests to protected endpoints.
- User location updates.
- Listing creation and image uploads.
- Location-based discovery.
- Listing updates and cancellations.
- Claim creation and duplicate claim prevention.
- Recipient selection and confirmation.
- Collection detail access permissions.
- Claim withdrawal and cancellation.
- Listing completion.
- Notification retrieval and read status updates.
- Invalid input and unauthorised resource access.

## Error Handling

The API uses centralised error-handling middleware and appropriate
HTTP status codes to communicate request outcomes.


| Status Code | Description |
| --- | --- |
| 200 | Successful request |
| 201 | Resource created |
| 400 | Invalid request or input |
| 401 | Authentication required or invalid token |
| 403 | Access forbidden |
| 404 | Resource or route not found |
| 409 | Conflict with current resource state |
| 413 | Uploaded image exceeds the permitted file size |
| 415 | Unsupported image format |
| 500 | Internal server error |


## Future Improvements

Potential future backend enhancements include:

- Automated integration and unit testing.
- OpenAPI and Swagger documentation.
- Real-time notifications using WebSockets.
- Automated background processing of expired deadlines.
- API rate limiting.
- Refresh token authentication.
- Structured logging and monitoring.
- Community impact statistics.
- Support for multiple images per listing.

## Project Links

- [Frontend Repository](https://github.com/dwrossouw/replace-app-client)
- [Backend Repository](https://github.com/dwrossouw/replace-app-server)
- [Deployed Application](https://replace-phi.vercel.app/)
- [Deployed Server](https://replace-app-server.vercel.app/)

## Author

**De Waal Rossouw**

Full-Stack Web Development – Ironhack

- [GitHub](https://github.com/dwrossouw)

## Acknowledgements

- **Ironhack** – For providing the knowledge, guidance and learning
  environment that made this project possible.
- **Instructors and fellow bootcamp students** – For their support,
  feedback and encouragement throughout the development journey.
- **Open-source community** – For the libraries, frameworks and
  resources used to build RePlace.
- **OpenStreetMap contributors** – For providing open geographical
  data and mapping resources.
- **Artificial Intelligence (ChatGPT)** – Used as a supporting tool
  throughout the development process, including project planning,
  brainstorming, problem-solving, debugging, code review, UI/UX
  design, documentation and learning. AI-assisted suggestions were
  reviewed and adapted to meet the project's requirements.
- **Ubuntu philosophy** – For inspiring the core values of RePlace:
  generosity, community, interconnectedness and belonging.

---

**RePlace – We Have More When We Share.**

Give something a second life. Bring your community a little closer.
