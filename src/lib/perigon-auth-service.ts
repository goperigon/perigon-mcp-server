export interface User {
  id: string;
  email: string;
  name?: string;
  imageUrl: string | null;
}

export class PerigonAuthService {
  public async validatePerigonUser(): Promise<User | null> {
    try {
      const response = await fetch("/v1/validate-user", {
        credentials: "include",
      });

      if (response.ok) {
        return (await response.json()) as User;
      } else if (response.status === 401) {
        return null;
      } else {
        console.error(
          `User validation failed: ${response.status} ${response.statusText}`
        );
        return null;
      }
    } catch (error) {
      console.error("Error validating Perigon user:", error);
      return null;
    }
  }
}
