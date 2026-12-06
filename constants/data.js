import { icons } from "./icons";

export const tabs = [
  { name: "index", title: "Home", icon: icons.home },
  { name: "teams", title: "Teams", icon: icons.wallet },
  { name: "posts", title: "Posts", icon: icons.compass },
  { name: "invitations", title: "Invitations", icon: icons.invitations },
  { name: "settings", title: "Settings", icon: icons.setting },
  // Hidden from pill — opened from the right-side create circle menu
  { name: "CreateTeam", title: "Create Team", icon: icons.team, hideFromBar: true },
];
