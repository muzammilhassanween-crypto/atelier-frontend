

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

            // Backend API address
            apiUrl : "https://atelier-backend-m01032133.onrender.com",,

            // Lessons will be loaded from MongoDB
            lessons: [],

            // Prevent duplicate checkout requests
            isCheckingOut: false
        };
    },

    // Runs automatically when Vue loads the website
    async mounted() {
        await this.loadLessons();
    },

    computed: {
        // Sort lessons without modifying the original array
        sortedLessons() {
            return [...this.lessons].sort((a, b) => {
                const first = a[this.sortBy];
                const second = b[this.sortBy];

                let comparison;

                if (typeof first === "number") {
                    comparison = first - second;
                } else {
                    comparison = String(first).localeCompare(
                        String(second)
                    );
                }

                return this.sortOrder === "asc"
                    ? comparison
                    : -comparison;
            });
        },

        // Calculate the total price of lessons in the cart
        cartTotal() {
            return this.cart.reduce((total, lessonId) => {
                const lesson = this.getLesson(lessonId);

                return lesson
                    ? total + lesson.price
                    : total;
            }, 0);
        },

        // Check whether the customer entered valid details
        canCheckout() {
            const validName =
                /^[A-Za-z ]+$/.test(this.customerName) &&
                this.customerName.trim().length > 0;

            const validPhone =
                /^[0-9]+$/.test(this.customerPhone) &&
                this.customerPhone.length > 0;

            return this.cart.length > 0 &&
                   validName &&
                   validPhone &&
                   !this.isCheckingOut;
        }
    },

    methods: {
        // GET: Retrieve all lessons from the backend
        async loadLessons() {
            try {
                const response = await fetch(
                    `${this.apiUrl}/lessons`
                );

                if (!response.ok) {
                    throw new Error("Failed to load lessons");
                }

                const data = await response.json();

                // MongoDB uses "space" while the frontend
                // uses "spaces". Convert it here.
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

        // Find a lesson using its numeric ID
        getLesson(id) {
            return this.lessons.find(
                lesson => lesson.id === id
            );
        },

        // Add one lesson place to the shopping cart
        addToCart(lesson) {
            if (lesson.spaces <= 0) {
                return;
            }

            this.cart.push(lesson.id);

            // Temporarily reduce spaces in the frontend.
            // MongoDB is updated only during checkout.
            lesson.spaces--;

            this.confirmation = "";
        },

        // Remove a lesson from the cart
        removeFromCart(index) {
            const lessonId = this.cart[index];
            const lesson = this.getLesson(lessonId);

            if (lesson) {
                // Restore the space in the frontend
                lesson.spaces++;
            }

            this.cart.splice(index, 1);
        },

        // Open or close the shopping cart
        toggleCart() {
            if (this.cart.length === 0 && !this.showCart) {
                return;
            }

            this.showCart = !this.showCart;
            window.scrollTo(0, 0);
        },

        // PUT: Update a lesson's availability in MongoDB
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

        // POST: Save the customer's order in MongoDB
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

        // Complete checkout using the backend API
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
                // Refresh availability from MongoDB before booking
                const response = await fetch(
                    `${this.apiUrl}/lessons`
                );

                if (!response.ok) {
                    throw new Error(
                        "Could not check lesson availability"
                    );
                }

                const currentLessons = await response.json();

                // Count how many spaces are being booked
                // for each lesson
                const quantities = {};

                for (const id of lessonIds) {
                    quantities[id] = (quantities[id] || 0) + 1;
                }

                // Verify that enough spaces are available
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

                // Save the customer order
                await this.saveOrder(
                    name,
                    phone,
                    lessonIds
                );

                // Update remaining spaces for each booked lesson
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

                // Clear the cart after successful checkout
                this.cart = [];

                this.customerName = "";
                this.customerPhone = "";
                this.showCart = false;

                // Reload updated availability from MongoDB
                await this.loadLessons();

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
