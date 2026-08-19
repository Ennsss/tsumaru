import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, Link, RouterProvider } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import "./index.css";
import { AuthProvider, RequireAuth } from "./lib/auth";
import { Layout } from "./components/Layout";
import Home from "./pages/Home";
import Browse from "./pages/Browse";
import Search from "./pages/Search";
import Manga from "./pages/Manga";
import Reader from "./pages/Reader";
import { Login, Register } from "./pages/Auth";
import { Bookmarks, History, ListPage, Lists } from "./pages/Library";

const qc = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 } },
});

function NotFound() {
  return (
    <div className="py-20 text-center">
      <div className="text-5xl font-extrabold">404</div>
      <div className="mt-2 text-muted">This page doesn't exist.</div>
      <Link to="/" className="btn-accent mt-6 inline-flex">Go home</Link>
    </div>
  );
}

const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      { path: "/", element: <Home /> },
      { path: "/browse", element: <Browse /> },
      { path: "/browse/:metric", element: <Browse /> },
      { path: "/search", element: <Search /> },
      { path: "/manga/:source/:id", element: <Manga /> },
      { path: "/read/:source/:chapterId", element: <Reader /> },
      { path: "/login", element: <Login /> },
      { path: "/register", element: <Register /> },
      { path: "/bookmarks", element: <RequireAuth><Bookmarks /></RequireAuth> },
      { path: "/history", element: <RequireAuth><History /></RequireAuth> },
      { path: "/lists", element: <RequireAuth><Lists /></RequireAuth> },
      { path: "/list/:id", element: <ListPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  </StrictMode>,
);
