
const { createApp } = Vue;

createApp({
    data() {
        return {
            // Website information
            siteName: "ATELIER",
            tagline: "Discover extraordinary learning experiences.",

            // Sorting settings
            sortBy: "subject",
            sortOrder: "asc",

            // Shopping cart
            cart: [],
            showCart: false,

            // Customer details
            customerName: "",
            customerPhone: "",
            confirmation: "",

            // Live Render backend API
            apiUrl: "https://atelier-backend-4r8f.onrender.com",

            // Lessons loaded from MongoDB
            lessons: [],

            // Prevent duplicate checkout requests
            isCheckingOut: false
        };
    },

    // Load lessons when the website starts
    async mounted() {
        await this.loadLessons();
    },

    computed: {
        // Sort lessons
        sortedLessons() {
            return [...this.lessons].sort((a, b) => {
                const first = a[this.sortBy];
                const second = b[this.sortBy];

                let comparison;

                if (typeof first === "number" && typeof second === "number") {
                    comparison = first - second;
                } else {
                    comparison = String(first ?? "").localeCompare(
                        String(second ?? "")
                    );
                }

                return this.sortOrder === "asc"
                    ? comparison
                    : -comparison;
            });
        },

        // Calculate total cart price
        cartTotal() {
            return this.cart.reduce((total, lessonId) => {
                const lesson = this.getLesson(lessonId);

                return lesson
                    ? total + lesson.price
                    : total;
            }, 0);
        },

        // Validate customer information
        canCheckout() {
            const validName =
                /^[A-Za-z ]+$/.test(this.customerName) &&
                this.customerName.trim().length > 0;

            const validPhone =
                /^[0-9]+$/.test(this.customerPhone) &&
                this.customerPhone.length > 0;

            return (
                this.cart.length > 0 &&
                validName &&
                validPhone &&
                !this.isCheckingOut
            );
        }
    },

    methods: {
        // GET: Load lessons from MongoDB through Render
        async loadLessons() {
            try {
                const response = await fetch(
                    `${this.apiUrl}/lessons`
                );

                if (!response.ok) {
                    throw new Error("Failed to load lessons");
                }

                const data = await response.json();

                if (!Array.isArray(data)) {
                    throw new Error("Invalid lessons response");
                }

                // Convert MongoDB "space" to frontend "spaces"
                this.lessons = data.map(lesson => ({
                    ...lesson,
                    spaces: lesson.space
                }));

            } catch (error) {
                console.error("Error loading lessons:", error);

                this.confirmation =
                    "Unable to load lessons. Please try again.";
            }
        },

        // Find a lesson by ID
        getLesson(id) {
            return this.lessons.find(
                lesson => lesson.id === id
            );
        },

        // Add a lesson to the cart
        addToCart(lesson) {
            if (lesson.spaces <= 0) {
                return;
            }

            this.cart.push(lesson.id);

            // Temporarily decrease displayed availability
            lesson.spaces--;

            this.confirmation = "";
        },

        // Remove a lesson from the cart
        removeFromCart(index) {
            const lessonId = this.cart[index];
            const lesson = this.getLesson(lessonId);

            if (lesson) {
                lesson.spaces++;
            }

            this.cart.splice(index, 1);
        },

        // Show or hide the shopping cart
        toggleCart() {
            if (this.cart.length === 0 && !this.showCart) {
                return;
            }

            this.showCart = !this.showCart;

            window.scrollTo(0, 0);
        },

        // PUT: Update lesson availability
        async updateLessonSpace(lessonId, newSpace) {
            const response = await fetch(
                `${this.apiUrl}/lessons/${lessonId}`,
                {
                    method: "PUT",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        space: newSpace
                    })
                }
            );

            if (!response.ok) {
                throw new Error(
                    `Failed to update lesson ${lessonId}`
                );
            }

            return response.json();
        },

        // POST: Save an order in MongoDB
        async saveOrder(name, phone, lessonIds) {
            const response = await fetch(
                `${this.apiUrl}/orders`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        name: name,
                        phone: phone,
                        lessonIds: lessonIds
                    })
                }
            );

            if (!response.ok) {
                throw new Error("Failed to save order");
            }

            return response.json();
        },

        // Complete checkout
        async checkout() {
            if (!this.canCheckout) {
                return;
            }

            this.isCheckingOut = true;
            this.confirmation = "";

            const name = this.customerName.trim();
            const phone = this.customerPhone;
            const lessonIds = [...this.cart];

            const count = lessonIds.length;
            const total = this.cartTotal;

            try {
                // Get latest availability
                const response = await fetch(
                    `${this.apiUrl}/lessons`
                );

                if (!response.ok) {
                    throw new Error(
                        "Could not check lesson availability"
                    );
                }

                const currentLessons = await response.json();

                // Count places requested per lesson
                const quantities = {};

                for (const id of lessonIds) {
                    quantities[id] = (quantities[id] || 0) + 1;
                }

                // Check available spaces
                for (const [id, quantity] of Object.entries(quantities)) {
                    const lesson = currentLessons.find(
                        item => item.id === Number(id)
                    );

                    if (!lesson || lesson.space < quantity) {
                        throw new Error(
                            "Some lessons no longer have enough spaces."
                        );
                    }
                }

                // Save order to MongoDB
                await this.saveOrder(
                    name,
                    phone,
                    lessonIds
                );

                // Update spaces in MongoDB
                for (const [id, quantity] of Object.entries(quantities)) {
                    const lesson = currentLessons.find(
                        item => item.id === Number(id)
                    );

                    const remainingSpaces =
                        lesson.space - quantity;

                    await this.updateLessonSpace(
                        Number(id),
                        remainingSpaces
                    );
                }

                // Clear cart and customer details
                this.cart = [];
                this.customerName = "";
                this.customerPhone = "";
                this.showCart = false;

                // Refresh lessons
                await this.loadLessons();

                // Show confirmation
                this.confirmation =
                    `Thank you, ${name}! Your booking for ` +
                    `${count} place(s), totalling £${total}, ` +
                    `has been confirmed.`;

                window.scrollTo(0, 0);

            } catch (error) {
                console.error("Checkout error:", error);

                this.confirmation =
                    "Booking could not be completed: " +
                    error.message +
                    " Please check your booking before retrying.";

            } finally {
                this.isCheckingOut = false;
            }
        }
    }
}).mount("#app");
