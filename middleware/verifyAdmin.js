const verifyAdmin = async (req, res, next) => {
  try {
    const cookie = req.headers.cookie;

    if (!cookie) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    const response = await fetch(
      `${process.env.FRONTEND_URL}/api/auth/get-session`,
      {
        method: "GET",
        headers: { cookie },
      }
    );

    const session = await response.json();

    if (!response.ok || !session?.user) {
      return res.status(401).send({
        success: false,
        message: "Please login first",
      });
    }

    if (session.user.role !== "admin") {
      return res.status(403).send({
        success: false,
        message: "Access denied. Admin only.",
      });
    }

    req.user = session.user;

    next();
  } catch (error) {
    console.error("Admin Authentication Error:", error);

    return res.status(500).send({
      success: false,
      message: "Authentication failed",
    });
  }
};

export default verifyAdmin;