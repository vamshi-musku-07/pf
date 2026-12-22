import { icons } from "./icons";

export const tabs = [
  { name: "index", title: "Home", icon: icons.home },
  { name: "teams", title: "Teams", icon: icons.wallet },
  { name: "posts", title: "Posts", icon: icons.compass },
  { name: "settings", title: "Settings", icon: icons.setting },
  // Hidden from pill — opened from the Home header (top right)
  { name: "invitations", title: "Invitations", icon: icons.invitations, hideFromBar: true },
  // Hidden from pill — opened from the + create menu in the middle of the pill
  { name: "CreateTeam", title: "Create Team", icon: icons.team, hideFromBar: true },
];
