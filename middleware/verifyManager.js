
const verifyManager = async (req, res, next) => {
  try {
    // Get login cookie from frontend request
    const cookie = req.headers.cookie;

    if (!cookie) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    // Verify Better Auth session
    const response = await fetch(
      `${process.env.FRONTEND_URL}/api/auth/get-session`,
      {
        method: "GET",
        headers: {
          cookie: cookie,
        },
      }
    );

    const session = await response.json();

    if (!response.ok || !session?.user) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    // Check manager role
    if (session.user.role !== "manager") {
      return res.status(403).send({
        success: false,
        message: "Access denied. Manager only.",
      });
    }

    // Save logged-in user
    req.user = session.user;

    next();
  } catch (error) {
    console.error("Manager Authentication Error:", error);

    res.status(500).send({
      success: false,
      message: "Authentication failed",
    });
  }
};

export default verifyManager;
