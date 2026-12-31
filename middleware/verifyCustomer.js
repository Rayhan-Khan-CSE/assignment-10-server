
const verifyCustomer = async (req, res, next) => {
    try {
        // Get login cookie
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

        // Check customer role
        if (session.user.role !== "customer") {
            return res.status(403).send({
                success: false,
                message: "Access denied. Customer only.",
            });
        }

        // Save logged-in customer
        req.user = session.user;

        next();

    } catch (error) {
        console.error("Customer Authentication Error:", error);

        res.status(500).send({
            success: false,
            message: "Authentication failed",
        });
    }
};

export default verifyCustomer;
