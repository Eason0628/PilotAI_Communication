import { createRouter, createWebHistory, createWebHashHistory } from "vue-router";
import Communication from "@/views/communication/index.vue";;
const routes = [
    {
        path: "/",
        name: "index",
        component: Communication,
    },
]
const router = createRouter({
    history: createWebHashHistory(),
    routes: routes,
});

export default router;