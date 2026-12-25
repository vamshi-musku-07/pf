import { Platform, StyleSheet, View } from "react-native";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { Icon, Photo, lime, ink } from "./ui";
import LocalMap from "./AreaMap.web";

export function Pin({ item }) {
  return (
    <View
      style={{
        borderColor: item.person?.slot.now ? lime : ink,
        borderWidth: 2,
        borderRadius: 22,
        padding: 2,
        backgroundColor: item.person ? "white" : lime,
      }}
    >
      {item.person ? (
        <Photo person={item.person} size={31} />
      ) : (
        <Icon name={item.game ? "people" : "location"} size={24} color={ink} />
      )}
    </View>
  );
}
export default function AreaMap({ items, area, span, onPick }) {
  if (Platform.OS === "android" && !process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY)
    return <LocalMap {...{ items, area, span, onPick }} />;
  return (
    <MapView
      style={StyleSheet.absoluteFill}
      initialRegion={{
        latitude: area.latitude,
        longitude: area.longitude,
        latitudeDelta: span,
        longitudeDelta: span,
      }}
      provider={Platform.OS === "android" ? PROVIDER_GOOGLE : undefined}
    >
      {items.map((item) => (
        <Marker key={item.id} coordinate={item.point} onPress={() => onPick(item)} title={item.title}>
          <Pin item={item} />
        </Marker>
      ))}
    </MapView>
  );
}
