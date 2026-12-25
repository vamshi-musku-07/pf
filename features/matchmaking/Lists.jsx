import { useState } from "react";
import { Alert, Share, View } from "react-native";
import { VenuePhoto, Seam } from "./Pass";
import { contribution, statuses, when, clock } from "./fixtures";
import {
  Button,
  Empty,
  Heading,
  Line,
  Page,
  Photo,
  Section,
  T,
  Tap,
  Tabs,
  grow,
  row,
  spread,
  useAction,
  useMatch,
} from "./ui";

function GameSummary({ game, details = false }) {
  const { theme, player } = useMatch();
  const available = game.capacity - game.members.length;
  return (
    <View style={{ gap: 8 }}>
      <VenuePhoto
        source={game.venue.photo}
        height={details ? 190 : 134}
        label={available ? available + " spot" + (available === 1 ? "" : "s") + " left" : "Game full"}
      />
      <Heading size={26}>{game.venue.name}</Heading>
      <T face="bold">
        {when(game.at)} – {clock(game.at + game.duration * 60000)}
      </T>
      <T size={13} dim>
        {game.sport} · {game.format} · {game.level} · {game.visibility}
      </T>
      <View style={[spread, { flexWrap: "wrap", gap: 6 }]}>
        <View style={row}>
          {game.members.slice(0, 4).map((id, i) => (
            <View
              key={id}
              style={{
                marginLeft: i ? -8 : 0,
                borderWidth: 2,
                borderColor: theme.surface,
                borderRadius: 22,
              }}
            >
              <Photo size={31} person={player(id)} />
            </View>
          ))}
          <T size={13} style={{ marginLeft: 7 }}>
            {game.members.length} of {game.capacity} joined
          </T>
        </View>
        <T face="bold">₹{game.cost} each</T>
      </View>
    </View>
  );
}
function Join({ game }) {
  const { api } = useMatch();
  const { busy, run } = useAction();
  const joined = game.members.includes(0);
  return (
    <Button
      kind={joined ? "secondary" : "primary"}
      busy={busy}
      disabled={!joined && game.members.length >= game.capacity}
      onPress={() => run(() => (joined ? api.leaveOpenGame : api.joinOpenGame)(game.id))}
    >
      {joined ? "Leave game" : "Join game"}
    </Button>
  );
}
export function Games({ navigation }) {
  const { state, sport, simulation } = useMatch();
  const games = state.games.filter(
    (g) => g.sport === sport.name && g.at > Date.now() && (simulation !== "No games" || g.hosted),
  );
  return (
    <View style={{ gap: 16 }}>
      <Section
        right={
          <Button small icon="add" onPress={() => navigation.push("Host")}>
            Host a game
          </Button>
        }
      >
        OPEN GAMES
      </Section>
      {!games.length && (
        <Empty title="No upcoming games">
          <T dim>Host the first game or switch sports.</T>
        </Empty>
      )}
      {games.map((game) => (
        <View style={{ gap: 12 }} key={game.id}>
          <Tap onPress={() => navigation.push("Game", { id: game.id })}>
            <GameSummary game={game} />
          </Tap>
          <View style={[row, { gap: 10 }]}>
            <Button
              style={grow}
              kind="secondary"
              onPress={() => navigation.push("Game", { id: game.id })}
            >
              View details
            </Button>
            <Join game={game} />
          </View>
          <Line />
        </View>
      ))}
    </View>
  );
}
export function Game({ route, navigation }) {
  const { state, player } = useMatch();
  const game = state.games.find((g) => g.id === route.params.id);
  const share = () =>
    Share.share({
      message: [
        "PlayFlash demo · " + game.sport,
        game.venue.name,
        when(game.at),
        "₹" + game.cost + " per player",
      ].join("\n"),
    }).catch(() => Alert.alert("Sharing unavailable"));
  return (
    <Page
      title={game.sport}
      footer={<Join game={game} />}
      right={
        <Button small kind="link" icon="share-outline" onPress={share}>
          Share
        </Button>
      }
    >
      <GameSummary game={game} details />
      <Button
        kind="secondary"
        icon="location-outline"
        onPress={() => navigation.push("Directions", { venue: game.venue })}
      >
        View location
      </Button>
      <Section>PARTICIPANTS</Section>
      {game.members.map((id) => (
        <Tap key={id} style={[row, { gap: 12 }]} onPress={() => navigation.push("Player", { id })}>
          <Photo person={player(id)} size={44} />
          <T face="bold" style={grow}>
            {player(id).name}
          </T>
          <T dim>{player(id).division}</T>
        </Tap>
      ))}
    </Page>
  );
}

export function Invitations({ navigation, initial = "Received" }) {
  const { state, sport, player, api } = useMatch();
  const [selected, change] = useState(initial);
  const matches = state.challenges.filter((c) => c.sport === sport.name && c.status === selected);
  const { busy, run } = useAction();
  return (
    <View style={{ gap: 15 }}>
      <Tabs values={statuses} value={selected} onChange={change} />
      {!matches.length && (
        <Empty title={"No " + selected.toLowerCase() + " challenges"}>
          <Button onPress={() => navigation.push("Search")}>Find a player</Button>
        </Empty>
      )}
      {matches.map((c) => {
        const p = player(c.opponent);
        return (
          <View key={c.id} style={{ gap: 11 }}>
            <Tap style={[row, { gap: 12 }]} onPress={() => navigation.push("Player", { id: p.id })}>
              <Photo person={p} size={62} />
              <View style={grow}>
                <T face="jakartaBold" size={17}>
                  {p.name}
                </T>
                <T dim>
                  {p.division} · {p.rating}
                </T>
              </View>
              <T face="scoreDisplay" size={21}>
                PROFILE ›
              </T>
            </Tap>
            <Seam />
            <T face="bold">
              {c.type} · {c.format} · {when(c.at)}
            </T>
            <T dim>
              {c.venue?.name || "Venue undecided"} · ₹{contribution(c)} your share
            </T>
            {!!c.message && <T>{c.message}</T>}
            {selected === "Received" && (
              <>
                <View style={[row, { gap: 9 }]}>
                  <Button
                    style={grow}
                    busy={busy}
                    onPress={() =>
                      run(
                        () => api.acceptChallenge(c.id),
                        () => navigation.push("Courts", { id: c.id }),
                      )
                    }
                  >
                    Accept
                  </Button>
                  <Button kind="secondary" onPress={() => navigation.push("Reschedule", { id: c.id })}>
                    Reschedule
                  </Button>
                </View>
                <Button kind="link" onPress={() => run(() => api.declineChallenge(c.id))}>
                  Decline
                </Button>
              </>
            )}
            {selected === "Sent" && (
              <Button kind="secondary" onPress={() => run(() => api.cancelChallenge(c.id))}>
                Cancel challenge
              </Button>
            )}
            {selected === "Accepted" && (
              <Button onPress={() => navigation.push("Lobby", { id: c.id })}>Open lobby</Button>
            )}
            {selected === "Completed" && (
              <>
                <Heading>{c.score} · +12 rating</Heading>
                <Button onPress={() => navigation.push("Challenge", { id: p.id })}>Rematch</Button>
              </>
            )}
            <Line />
          </View>
        );
      })}
    </View>
  );
}
export function InvitationPage({ navigation, route }) {
  return (
    <Page title="Challenges">
      <Invitations navigation={navigation} initial={route.params.status} />
    </Page>
  );
}
