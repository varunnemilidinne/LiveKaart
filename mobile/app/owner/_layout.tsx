import { Stack, useRouter } from "expo-router";
import { useEffect } from "react";
import { useAuth } from "../../lib/auth";

export default function OwnerLayout() {
  const { session, role, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) { router.replace("/auth/login"); return; }
    if (role && role !== "owner") router.replace("/");
  }, [session, role, loading]);

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="post" options={{ presentation: "modal" }} />
      <Stack.Screen name="edit/[id]" options={{ presentation: "modal" }} />
    </Stack>
  );
}
