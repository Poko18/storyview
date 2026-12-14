import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/react/avatar";
import type { Owner } from "@/lib/github";

function Face({ person, className = "size-5" }: { person: Owner; className?: string }) {
  return (
    <Avatar className={`shrink-0 ${className}`} title={person.login}>
      {person.avatar && <AvatarImage src={person.avatar} alt="" />}
      <AvatarFallback className="text-xs">{person.login[0].toUpperCase()}</AvatarFallback>
    </Avatar>
  );
}

export { Face };
