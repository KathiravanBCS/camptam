import { Center, Loader } from '@mantine/core';

export function PageLoader() {
  return (
    <Center h="100dvh" data-component="page-loader">
      <Loader />
    </Center>
  );
}
