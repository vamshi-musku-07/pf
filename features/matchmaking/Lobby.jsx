import { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { VenuePhoto, Seam } from "./Pass";
import { contribution, when } from "./fixtures";
import { venues } from "./courts";
import { distance } from "./sports";
import { recommendations } from "./players";
import { Versus } from "./HeadToHead";
import AreaMap from "./AreaMap";
import {
  Button,
  Field,
  Heading,
  Line,
  Page,
  Photo,
  Section,
  Sheet,
  T,
  grow,
  row,
  spread,
  pulse,
  useAction,
  useMatch,
} from "./ui";

export function Courts({ route, navigation }) {
  const { area, sport, player, state, simulation, api } = useMatch();
  const { busy, run } = useAction();
  const match = state.challenges.find((m) => m.id === route.params.id);
  const [own, setOwn] = useState(false);
  const [name, set] = useState("");
  const [confirmed, confirm] = useState(false);
  const [taken, block] = useState(null);
  if (!match) return null;
  const p = player(match.opponent);
  const courts = venues(sport, area, p);
  const lobby = () => navigation.replace("Lobby", { id: match.id });
  const select = (venue, booking) =>
    run(
      async () => {
        try {
          return await api.selectCourt(match.id, venue, booking, simulation);
        } catch (error) {
          block(venue?.id);
          throw error;
        }
      },
      () => {
        if (booking === "Confirmed") {
          pulse();
          confirm(true);
        } else lobby();
      },
    );
  if (confirmed)
    return (
      <Page
        title="Court confirmed"
        center
        back={lobby}
        footer={<Button onPress={lobby}>Open match lobby</Button>}
      >
        <VenuePhoto source={match.venue.photo} height={200} label="COURT CONFIRMED" />
        <Heading size={27}>{match.venue.name}</Heading>
        <T face="bold">
          {when(match.at)} · {match.duration} min
        </T>
        <T>₹{contribution(match)} your share</T>
        <T dim>Demo reservation only. No payment was taken.</T>
      </Page>
    );
  return (
    <Page
      title="Choose a court"
      right={
        <Button small kind="link" onPress={() => select(null, "Decide later")}>
          Decide later
        </Button>
      }
    >
      <Heading>
        {sport.name} · {match.format}
      </Heading>
      <Button kind="secondary" onPress={() => setOwn(true)}>
        Already have a court
      </Button>
      {courts.map((v) => (
        <View key={v.id} style={{ gap: 10 }}>
          <VenuePhoto source={v.photo} label={when(match.at)} />
          <View style={spread}>
            <Heading style={{ flexShrink: 1 }}>{v.name}</Heading>
            <T face="bold">{v.rating} / 5</T>
          </View>
          <T dim>
            {v.away} km from you · {v.other} km from {p.name.split(" ")[0]}
          </T>
          <Seam />
          <T face="bold">
            {match.duration} min · ₹{(v.price * match.duration) / 60} total · ₹
            {contribution({ ...match, venue: v })} your share
          </T>
          <Button disabled={busy || v.id === taken} onPress={() => select(v, "Confirmed")}>
            {v.id === taken ? "Court unavailable" : "Select court"}
          </Button>
        </View>
      ))}
      {own && (
        <Sheet title="Your court" onClose={() => setOwn(false)}>
          <Field label="Public venue" value={name} onChangeText={set} placeholder="Court name" />
          <Button
            disabled={!name.trim()}
            onPress={() => {
              setOwn(false);
              select({ name: name.trim() }, "Already booked");
            }}
          >
            Use this court
          </Button>
        </Sheet>
      )}
    </Page>
  );
}

function Countdown({ at }) {
  const [now, set] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil((at - now) / 1000));
  const time = [Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
  return (
    <View style={{ alignItems: "center", gap: 3 }}>
      <T face="extraBold" dim size={11} style={{ letterSpacing: 1.6 }}>
        {remaining ? "STARTS IN" : "MATCH TIME"}
      </T>
      <Heading size={44} style={{ letterSpacing: 1.5 }}>
        {time}
      </Heading>
    </View>
  );
}

export function Lobby({ route, navigation }) {
  const { api, state, area, sport, player, filters, theme } = useMatch();
  const { busy, run } = useAction();
  const [sheet, open] = useState(null);
  const [draft, set] = useState("");
  const id = route.params.id;
  const match = state.challenges.find((c) => c.id === id);
  if (!match) return null;
  const p = player(match.opponent);
  const close = () => open(null);
  const replacements = recommendations(sport, area, {
    ...filters,
    day: "Any",
    period: "Any",
    radius: 20,
    format: match.format,
    type: match.type,
  }).filter(
    (pl) =>
      !state.challenges.some(
        (c) => c.opponent === pl.id && c.status !== "Completed" && c.sport === sport.name,
      ),
  );
  const cancel = () =>
    Alert.alert("Cancel this match?", "This removes it from your demo schedule.", [
      { text: "Keep match", style: "cancel" },
      {
        text: "Cancel match",
        style: "destructive",
        onPress: () =>
          run(
            () => api.cancelChallenge(id),
            () => navigation.popToTop(),
          ),
      },
    ]);
  return (
    <Page
      title="Match lobby"
      footer={
        <Button busy={busy} disabled={match.checked} onPress={() => run(() => api.checkIn(id), pulse)}>
          {match.checked ? "Checked in" : "Check in"}
        </Button>
      }
    >
      <Countdown at={match.at} />
      <Versus opponent={p} />
      <Heading>
        {sport.name} · {match.format} · {match.type}
      </Heading>
      <T>
        {when(match.at)} · {match.duration} min
      </T>
      <Line />
      <Heading>{match.venue?.name || "Court undecided"}</Heading>
      <T>Booking · {match.booking}</T>
      <T dim>
        Payment · {match.venue?.price ? "₹" + contribution(match) + " share" : "Arranged separately"} ·
        Demo only
      </T>
      <Button kind="secondary" onPress={() => navigation.replace("Courts", { id })}>
        Choose court
      </Button>
      {match.venue?.point && (
        <Button
          kind="secondary"
          icon="navigate-outline"
          onPress={() => navigation.push("Directions", { venue: match.venue })}
        >
          Directions
        </Button>
      )}
      <Line />
      <Section>MATCH CHAT</Section>
      <View style={{ backgroundColor: theme.surfaceAlt, padding: 14, borderRadius: 12, gap: 7 }}>
        <T face="bold">{p.name}</T>
        <T>See you at the court. I’ll arrive a little early.</T>
      </View>
      {match.chats.map((message, i) => (
        <T key={i} style={{ textAlign: "right" }}>
          {message}
        </T>
      ))}
      <Field
        label="Message"
        placeholder="Write a message"
        value={draft}
        onChangeText={set}
        maxLength={500}
        multiline
      />
      <Button
        disabled={!draft.trim()}
        kind="secondary"
        onPress={() =>
          run(
            () => api.chat(id, draft),
            () => set(""),
          )
        }
      >
        Send message
      </Button>
      <Line />
      <Button kind="secondary" onPress={() => navigation.push("Reschedule", { id })}>
        Reschedule
      </Button>
      <Button kind="secondary" onPress={() => open("replace")}>
        Find replacement
      </Button>
      <Button kind="danger" onPress={cancel}>
        Cancel match
      </Button>
      {sheet && (
        <Sheet title="Choose a replacement" onClose={close}>
          {!replacements.length && <T>No available replacements. Try rescheduling.</T>}
          {replacements.map((person) => (
            <View key={person.id} style={[row, { gap: 10 }]}>
              <Photo person={person} size={44} />
              <View style={grow}>
                <T face="bold">{person.name}</T>
                <T dim>
                  {person.rating} · {person.away} km
                </T>
              </View>
              <Button small onPress={() => run(() => api.replacePlayer(id, person.id), close)}>
                Select
              </Button>
            </View>
          ))}
        </Sheet>
      )}
    </Page>
  );
}

export function Directions({ route }) {
  const { area } = useMatch();
  const { venue } = route.params;
  const km = distance(area, venue.point);
  const delta = venue.point.latitude - area.latitude;
  const heading = Math.atan2(venue.point.longitude - area.longitude, delta);
  const bearing = [
    "north",
    "north-east",
    "east",
    "south-east",
    "south",
    "south-west",
    "west",
    "north-west",
  ][(Math.round((heading * 4) / Math.PI) + 8) % 8];
  return (
    <Page title="Venue location">
      <Heading>{venue.name}</Heading>
      <View style={{ height: 330, overflow: "hidden", borderRadius: 16 }}>
        <AreaMap
          area={area}
          items={[{ title: venue.name, id: "destination", point: venue.point }]}
          onPick={() => {}}
          span={Math.max(0.04, km * 0.03)}
        />
      </View>
      <T face="bold">
        From {area.name} · {km} km {bearing}
      </T>
      <T dim>Approximate direction to a simulated venue. No live routing.</T>
    </Page>
  );
}
