import { useEffect, useState } from "react";

function ProfilePage() {
  const [user, setUser] = useState(null);
  const [message, setMessage] = useState("Loading profile...");

  useEffect(() => {
    fetch("http://localhost:5000/api/auth/me", {
      credentials: "include",
    })
      .then(async (response) => {
        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.error?.message || "Could not load profile.");
        }

        return data;
      })
      .then((data) => setUser(data.user))
      .catch((error) => setMessage(error.message));
  }, []);

  if (!user) {
    return <main><p>{message}</p></main>;
  }

  return (
    <main>
      <h1>My profile</h1>
      <p>Name: {user.name}</p>
      <p>Email: {user.email}</p>
    </main>
  );
}

export default ProfilePage;